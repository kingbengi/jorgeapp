import hmac
import json
import re
import unicodedata

from django.conf import settings
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from pedidos.models import Pedido
from pedidos.serializers import PedidoSerializer

# Nombres de campo aceptados por campo interno. Chatfuel envía las claves tal
# cual se configuren en su bloque HTTP, así que además del nombre canónico en
# español se reconocen los alias habituales en inglés. La comparación de
# claves es insensible a mayúsculas, espacios, guiones y tildes.
_ALIASES = {
    "nombre": (
        "nombre", "nombre_cliente", "cliente_nombre", "cliente",
        "nombre_completo", "name", "full_name", "customer_name",
    ),
    "telefono": (
        "telefono", "tel", "phone", "phone_number", "celular",
        "numero", "whatsapp", "telefono_whatsapp",
    ),
    "correo": ("correo", "email", "e_mail", "mail"),
    "direccion": (
        "direccion", "address", "direccion_entrega", "domicilio",
    ),
    "comuna": ("comuna", "city", "ciudad", "localidad"),
    "producto": (
        "producto", "product", "producto_solicitado", "tipo",
        "tipo_cilindro", "cilindro", "item", "descripcion_producto",
    ),
    "cantidad": (
        "cantidad", "quantity", "qty", "unidades",
        "cantidad_cilindros", "num_cilindros", "cilindros",
    ),
    "notas": (
        "notas", "nota", "observaciones", "observacion",
        "comentarios", "comentario", "mensaje", "message",
        "detalle", "detalles",
    ),
    "external_id": (
        "external_id", "pedido_id", "order_id", "chatfuel_user_id",
        "user_id", "id_usuario", "conversation_id",
    ),
}

# Límites de los campos del modelo: un valor más largo se trunca en vez de
# rechazar el pedido completo (el valor íntegro igual queda en ``datos``).
_LIMITES = {
    "nombre": 255,
    "telefono": 40,
    "direccion": 255,
    "comuna": 120,
    "producto": 255,
    "external_id": 120,
    "notas": 2000,
}

_CORREO_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ENTERO_RE = re.compile(r"\d+")


def _normalizar_clave(clave):
    """Clave comparable: minúsculas, sin tildes, espacios ni guiones."""
    texto = unicodedata.normalize("NFKD", str(clave))
    texto = texto.encode("ascii", "ignore").decode("ascii").lower().strip()
    return re.sub(r"[\s\-]+", "_", texto)


def _buscar(payload, aliases):
    """Primer valor no vacío entre los alias, sin importar cómo venga la clave."""
    por_clave = {}
    for clave, valor in payload.items():
        por_clave.setdefault(_normalizar_clave(clave), valor)
    for alias in aliases:
        valor = por_clave.get(_normalizar_clave(alias))
        if valor is not None and str(valor).strip() != "":
            return valor
    return None


def _texto(valor, limite):
    if valor is None:
        return ""
    if isinstance(valor, (dict, list)):
        texto = json.dumps(valor, ensure_ascii=False)
    else:
        texto = str(valor).strip()
    return texto[:limite]


def _cantidad(valor):
    """Cantidad como entero; Chatfuel suele interpolarla como texto ("2")."""
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor if valor >= 0 else None
    if isinstance(valor, float):
        return int(valor) if valor >= 0 and valor.is_integer() else None
    encontrado = _ENTERO_RE.search(str(valor))
    return int(encontrado.group()) if encontrado else None


def _normalizar(payload):
    """Traduce el cuerpo recibido a los campos del modelo (todos opcionales)."""
    correo = _texto(_buscar(payload, _ALIASES["correo"]), 254)
    return {
        "nombre": _texto(_buscar(payload, _ALIASES["nombre"]), _LIMITES["nombre"]),
        "telefono": _texto(
            _buscar(payload, _ALIASES["telefono"]), _LIMITES["telefono"]
        ),
        "correo": correo if _CORREO_RE.match(correo) else "",
        "direccion": _texto(
            _buscar(payload, _ALIASES["direccion"]), _LIMITES["direccion"]
        ),
        "comuna": _texto(_buscar(payload, _ALIASES["comuna"]), _LIMITES["comuna"]),
        "producto": _texto(
            _buscar(payload, _ALIASES["producto"]), _LIMITES["producto"]
        ),
        "cantidad": _cantidad(_buscar(payload, _ALIASES["cantidad"])),
        "notas": _texto(_buscar(payload, _ALIASES["notas"]), _LIMITES["notas"]),
        "external_id": _texto(
            _buscar(payload, _ALIASES["external_id"]), _LIMITES["external_id"]
        ),
    }


def _payload_crudo(request_data):
    """Cuerpo como dict plano; acepta listas y envoltorios {"pedido": {...}}."""
    if hasattr(request_data, "lists"):  # QueryDict de un envío no-JSON
        return {
            clave: valores[-1] if valores else ""
            for clave, valores in request_data.lists()
        }
    if isinstance(request_data, list):
        return {"items": request_data}
    if not isinstance(request_data, dict):
        return {}
    for envoltura in ("pedido", "order", "data"):
        interna = request_data.get(envoltura)
        if isinstance(interna, dict) and interna:
            return {**request_data, **interna}
    return request_data


def _token_valido(request, esperado):
    encabezado = request.headers.get("Authorization", "")
    esquema, _, token = encabezado.partition(" ")
    return (
        esquema.lower() == "bearer"
        and bool(token.strip())
        and hmac.compare_digest(token.strip(), esperado)
    )


class PedidoChatfuelView(APIView):
    """Recibe pedidos de Chatfuel: POST /api/pedidos/ (también sin barra final).

    Chatfuel no tiene un usuario de JorgeGas, por eso la vista no usa la
    autenticación JWT global: se sale con ``authentication_classes`` y
    ``permission_classes`` vacíos y la autorización se hace aquí mismo,
    comparando el encabezado ``Authorization: Bearer <CHATFUEL_API_KEY>``
    con el secreto del entorno. Si la clave no está configurada se rechaza
    todo (503): nunca se aceptan pedidos sin autenticar.
    """

    authentication_classes = []
    permission_classes = []

    def post(self, request):
        esperado = getattr(settings, "CHATFUEL_API_KEY", "") or ""
        if not esperado:
            return Response(
                {
                    "detail": (
                        "La integración con Chatfuel no está configurada "
                        "en el servidor (falta CHATFUEL_API_KEY)."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if not _token_valido(request, esperado):
            respuesta = Response(
                {
                    "detail": (
                        "Token de Chatfuel inválido o ausente. Envía "
                        "Authorization: Bearer <CHATFUEL_API_KEY>."
                    )
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )
            respuesta["WWW-Authenticate"] = "Bearer"
            return respuesta

        crudo = _payload_crudo(request.data)
        if not crudo or not any(
            valor is not None and str(valor).strip() != ""
            for valor in crudo.values()
        ):
            return Response(
                {"detail": "El cuerpo JSON debe contener al menos un campo."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = PedidoSerializer(data=_normalizar(crudo))
        serializer.is_valid(raise_exception=True)
        pedido = serializer.save(
            origen="chatfuel",
            estado=Pedido.Estado.RECIBIDO,
            datos=crudo,
        )
        return Response(
            PedidoSerializer(pedido).data,
            status=status.HTTP_201_CREATED,
        )
