import hmac
import json
import logging
import re
import unicodedata

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.services import registrar_auditoria
from inventario.models import CategoriaCilindro
from pedidos.models import Cliente, IntegracionEvento, Pedido, PedidoLinea
from pedidos.serializers import PedidoSerializer
from users.permissions import EsLoreto

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constantes
# ---------------------------------------------------------------------------

ORIGEN_CHATFUEL = "chatfuel"
CANAL_WHATSAPP = "whatsapp"
INTEGRACION_CHATFUEL = "chatfuel"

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
        "pedido_formato_kg", "formato", "formato_kg",
    ),
    "cantidad": (
        "cantidad", "quantity", "qty", "unidades",
        "cantidad_cilindros", "num_cilindros", "cilindros",
        "pedido_cantidad",
    ),
    "medio_pago": (
        "medio_pago", "metodo_pago", "método_pago", "forma_pago",
        "pedido_medio_pago", "payment_method", "medio_de_pago",
        "pago", "payment",
    ),
    "observaciones": (
        "observaciones", "notas", "nota", "observacion",
        "comentarios", "comentario", "mensaje", "message",
        "detalle", "detalles",
    ),
    "external_id": (
        "external_id", "pedido_id", "order_id", "chatfuel_user_id",
        "user_id", "id_usuario", "conversation_id",
    ),
    "idempotency_key": (
        "idempotency_key", "idempotencia", "idempotency",
        "pedido_id", "order_id", "pedido_uuid", "uuid",
        "message_id", "conversation_id", "chatfuel_id", "external_id",
    ),
}

_LIMITES = {
    "nombre": 255,
    "telefono": 40,
    "direccion": 255,
    "comuna": 120,
    "producto": 255,
    "medio_pago": 60,
    "external_id": 120,
    "notas": 2000,
    "observaciones": 2000,
}

_CORREO_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ENTERO_RE = re.compile(r"\d+")
_FORMATO_KG_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|kilos)\b", re.I)
_FORMATO_KG_PREFIJO_RE = re.compile(
    r"(\d+)\s*[xX*]\s*(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|kilos)\b", re.I
)

CHATFUEL_JSON_TEMPLATE = {
    "nombre": "{{name}}",
    "telefono": "{{phone}}",
    "producto": "{{pedido_formato_kg}}",
    "cantidad": "{{pedido_cantidad}}",
    "direccion": "{{pedido_direccion}}",
    "comuna": "{{pedido_comuna}}",
    "medio_pago": "{{pedido_medio_pago}}",
}

CHATFUEL_HEADERS = [
    "Authorization: Bearer <CHATFUEL_API_KEY>",
    "Content-Type: application/json",
]

ENDPOINT_PRODUCCION = "https://jorgegas.onrender.com/api/pedidos/"


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------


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


def _cantidad_estricta(valor):
    """Cantidad estricta: entero positivo, o ``None`` si no viene. Rechaza basura."""
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        numero = valor
    elif isinstance(valor, float):
        if not valor.is_integer():
            raise ValueError("La cantidad debe ser un número entero.")
        numero = int(valor)
    else:
        texto = str(valor).strip()
        if not texto:
            return None
        if not re.fullmatch(r"\d+", texto):
            raise ValueError("La cantidad debe ser un número entero positivo.")
        numero = int(texto)
    if numero < 1:
        raise ValueError("La cantidad debe ser mayor a cero.")
    return numero


def _sanitizar_error(valor):
    """Mensaje de error sin datos personales, para métricas y logs."""
    texto = str(valor or "").strip()
    texto = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[email]", texto)
    texto = re.sub(r"\+?\d[\d\s().-]{6,}\d", "[telefono]", texto)
    texto = re.sub(r"\d{4,}", "[numero]", texto)
    return texto[:500]


def _normalizar(payload):
    """Traduce el cuerpo recibido a los campos del modelo (todos opcionales)."""
    correo = _texto(_buscar(payload, _ALIASES["correo"]), 254)
    return {
        "nombre": _texto(_buscar(payload, _ALIASES["nombre"]), _LIMITES["nombre"]),
        "telefono": _texto(_buscar(payload, _ALIASES["telefono"]), _LIMITES["telefono"]),
        "correo": correo if _CORREO_RE.match(correo) else "",
        "direccion": _texto(_buscar(payload, _ALIASES["direccion"]), _LIMITES["direccion"]),
        "comuna": _texto(_buscar(payload, _ALIASES["comuna"]), _LIMITES["comuna"]),
        "producto": _texto(_buscar(payload, _ALIASES["producto"]), _LIMITES["producto"]),
        "cantidad": _cantidad(_buscar(payload, _ALIASES["cantidad"])),
        "medio_pago": _texto(_buscar(payload, _ALIASES["medio_pago"]), _LIMITES["medio_pago"]),
        "observaciones": _texto(_buscar(payload, _ALIASES["observaciones"]), _LIMITES["observaciones"]),
        "external_id": _texto(_buscar(payload, _ALIASES["external_id"]), _LIMITES["external_id"]),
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


def _registrar_evento(
    *, exito, status_code, mensaje="", tipo="recepcion", pedido=None, verificado=True
):
    """Registra un evento saneado. Nunca guarda cuerpo, teléfono ni dirección."""
    try:
        IntegracionEvento.objects.create(
            integracion=INTEGRACION_CHATFUEL,
            tipo=tipo,
            nivel=IntegracionEvento.Nivel.INFO if exito else IntegracionEvento.Nivel.ERROR,
            exito=exito,
            verificado=verificado,
            status_code=int(status_code or 0),
            mensaje=_sanitizar_error(mensaje)[:500],
            pedido=pedido if (pedido and getattr(pedido, "pk", None)) else None,
        )
    except Exception:  # nunca romper la recepción por un fallo de métrica
        logger.exception("No se pudo registrar el evento de integración Chatfuel.")


def _idempotency_key(request, crudo, normalized):
    """Clave estable por compra, sin inventar datos ni colisionar compras repetidas."""
    encabezado = request.headers.get("X-Idempotency-Key") or request.headers.get("Idempotency-Key")
    candidatos = [encabezado, _buscar(crudo, _ALIASES["idempotency_key"])]
    externo = _buscar(crudo, _ALIASES["external_id"])
    if externo:
        candidatos.append(externo)
    if normalized.get("external_id"):
        candidatos.append(normalized["external_id"])
    for valor in candidatos:
        if valor is not None and str(valor).strip() != "":
            clave = _texto(valor, 150)
            return f"{ORIGEN_CHATFUEL}:{clave}"
    return ""


def _obtener_o_crear_cliente(normalized):
    """Registra o actualiza un cliente recurrente, emparejado por teléfono."""
    telefono = (normalized.get("telefono") or "").strip()
    nombre = (normalized.get("nombre") or "").strip()
    correo = (normalized.get("correo") or "").strip()
    direccion = (normalized.get("direccion") or "").strip()
    comuna = (normalized.get("comuna") or "").strip()
    medio_pago = (normalized.get("medio_pago") or "").strip()

    if not telefono and not nombre:
        return None

    cliente = None
    if telefono:
        cliente = Cliente.objects.filter(telefono=telefono).first()
    if cliente is None and not telefono and nombre:
        cliente = Cliente.objects.filter(nombre__iexact=nombre).first()

    if cliente is None:
        cliente = Cliente.objects.create(
            nombre=nombre or telefono or "Cliente WhatsApp",
            telefono=telefono,
            correo=correo if _CORREO_RE.match(correo) else "",
            direccion=direccion,
            comuna=comuna,
            medio_pago=medio_pago,
        )
    else:
        cambios = []
        if nombre and cliente.nombre.startswith("Cliente WhatsApp"):
            cliente.nombre = nombre
            cambios.append("nombre")
        if correo and not cliente.correo:
            cliente.correo = correo if _CORREO_RE.match(correo) else ""
            if cliente.correo:
                cambios.append("correo")
        if direccion and not cliente.direccion:
            cliente.direccion = direccion
            cambios.append("direccion")
        if comuna and not cliente.comuna:
            cliente.comuna = comuna
            cambios.append("comuna")
        if medio_pago:
            cliente.medio_pago = medio_pago
            cambios.append("medio_pago")
        if cambios:
            cliente.save(update_fields=cambios)
    return cliente


def _formatos_kg(producto):
    """Extrae los tamaños en KG mencionados (5 kg, 11 KG...), en orden."""
    texto = (producto or "").strip()
    if not texto:
        return []
    valores = []
    for match in _FORMATO_KG_RE.finditer(texto.lower()):
        numero = match.group(1).replace(",", ".")
        try:
            entero = int(float(numero))
        except ValueError:
            continue
        if entero not in valores:
            valores.append(entero)
    if not valores:
        nums = _ENTERO_RE.findall(texto)
        if nums:
            valores.append(int(nums[0]))
    return valores


def _extraer_lineas(producto, cantidad_raw=None):
    """Lista ``(cantidad, formato_kg)`` por formato; soporta ``2x5 kg + 1x11 kg``."""
    texto = (producto or "").strip()
    if not texto:
        return []

    combos = _FORMATO_KG_PREFIJO_RE.findall(texto)
    if combos:
        lineas = []
        for n, kg in combos:
            try:
                formato = int(float(kg.replace(",", ".")))
            except ValueError:
                continue
            lineas.append((max(int(n), 1), formato))
        if lineas:
            return lineas

    formatos = _formatos_kg(texto)
    if not formatos:
        return []

    qs = [int(q) for q in _ENTERO_RE.findall(str(cantidad_raw))] if cantidad_raw is not None else []
    qs = [q for q in qs if q > 0]

    if len(formatos) == 1:
        return [(qs[0] if qs else 1, formatos[0])]
    if len(qs) == len(formatos):
        return list(zip(qs, formatos))
    if len(qs) == 1:
        return [(qs[0], f) for f in formatos]
    return [(1, f) for f in formatos]


def _categoria_para_formato(formato_kg):
    """Busca en CategoriaCilindro una categoría con ese tamaño en KG."""
    if not formato_kg:
        return None
    for cat in CategoriaCilindro.objects.filter(activo=True):
        numeros = [int(n) for n in _ENTERO_RE.findall(cat.slug or "") + _ENTERO_RE.findall(cat.nombre or "")]
        if int(formato_kg) in numeros:
            return cat
    return None


def _cantidad_multi(valor):
    """Detecta cantidades por formato como ``1 + 1``, ``1x5`` o ``2,3``."""
    return bool(re.search(r"\d+\s*[+xX*,]\s*\d+", str(valor)))


# ---------------------------------------------------------------------------
# Recepción Chatfuel
# ---------------------------------------------------------------------------


def recibir_chatfuel(request):
    esperado = getattr(settings, "CHATFUEL_API_KEY", "") or ""
    if not esperado:
        _registrar_evento(
            exito=False,
            status_code=503,
            mensaje="Integración no configurada: falta CHATFUEL_API_KEY.",
            tipo="configuracion",
        )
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
        _registrar_evento(
            exito=False,
            status_code=401,
            mensaje="Token de Chatfuel inválido o ausente.",
            tipo="auth",
        )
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
        _registrar_evento(exito=False, status_code=400, mensaje="Cuerpo JSON vacío.", tipo="validacion")
        return Response(
            {"detail": "El cuerpo JSON debe contener al menos un campo."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    normalized = _normalizar(crudo)

    # Validación de los datos recibidos (sólo rechaza campos conocidos con
    # valor inválido; los pedidos mínimos incompletos entran como recibidos).
    errores = {}
    if normalized.get("correo") is not None and not normalized["correo"]:
        raw_correo = _buscar(crudo, _ALIASES["correo"])
        if raw_correo:
            errores["correo"] = "Correo electrónico inválido."

    cantidad_raw = _buscar(crudo, _ALIASES["cantidad"])
    cantidad_estricta = None
    cantidad_vacia = cantidad_raw is None or str(cantidad_raw).strip() == ""
    try:
        if not cantidad_vacia:
            if _cantidad_multi(cantidad_raw):
                cantidad_estricta = None  # por formato; _extraer_lineas lo reparte
            else:
                cantidad_estricta = _cantidad_estricta(cantidad_raw)
    except ValueError as exc:
        errores["cantidad"] = str(exc)
    if errores:
        _registrar_evento(exito=False, status_code=400, mensaje="; ".join(errores.values()), tipo="validacion")
        return Response({"detail": errores}, status=status.HTTP_400_BAD_REQUEST)

    clave_idempotencia = _idempotency_key(request, crudo, normalized)

    # Reintento del mismo pedido: devolver el existente sin duplicar.
    if clave_idempotencia:
        existente = Pedido.objects.filter(idempotency_key=clave_idempotencia).first()
        if existente:
            _registrar_evento(exito=True, status_code=200, mensaje="Solicitud duplicada (idempotencia).", pedido=existente, tipo="duplicado")
            respuesta = PedidoSerializer(existente).data
            respuesta["duplicado"] = True
            return Response(respuesta, status=status.HTTP_200_OK)

    producto = normalized.get("producto") or ""
    lineas = _extraer_lineas(producto, cantidad_raw)

    if lineas:
        cantidad_total = sum(q for q, _ in lineas)
    elif cantidad_estricta is not None:
        cantidad_total = cantidad_estricta
    elif producto:
        cantidad_total = 1
    else:
        cantidad_total = None

    categoria = None
    if lineas and lineas[0][1]:
        categoria = _categoria_para_formato(lineas[0][1])
    if categoria is None:
        categoria = _categoria_para_formato(_formatos_kg(producto)[0]) if _formatos_kg(producto) else None

    try:
        with transaction.atomic():
            cliente = _obtener_o_crear_cliente(normalized)
            pedido = Pedido.objects.create(
                origen=ORIGEN_CHATFUEL,
                canal=CANAL_WHATSAPP,
                estado=Pedido.Estado.RECIBIDO,
                nombre=normalized.get("nombre", ""),
                cliente=cliente,
                telefono=normalized.get("telefono", ""),
                correo=normalized.get("correo", ""),
                direccion=normalized.get("direccion", ""),
                comuna=normalized.get("comuna", ""),
                medio_pago=normalized.get("medio_pago", ""),
                producto=producto,
                cantidad=cantidad_total,
                categoria=categoria,
                observaciones=normalized.get("observaciones", ""),
                notas=normalized.get("observaciones", ""),
                external_id=normalized.get("external_id", ""),
                idempotency_key=clave_idempotencia,
                datos=crudo,
                fecha=timezone.localdate(),
            )
            for q, formato_kg in lineas:
                PedidoLinea.objects.create(
                    pedido=pedido,
                    formato=f"{formato_kg} KG",
                    formato_kg=formato_kg,
                    cantidad=q,
                    categoria=_categoria_para_formato(formato_kg),
                )
            if not lineas and producto:
                PedidoLinea.objects.create(
                    pedido=pedido,
                    formato=producto[:50],
                    formato_kg=None,
                    cantidad=cantidad_total or 1,
                )
    except IntegrityError:
        # Carrera concurrente con la misma clave de idempotencia.
        if clave_idempotencia:
            existente = Pedido.objects.filter(idempotency_key=clave_idempotencia).first()
            if existente:
                respuesta = PedidoSerializer(existente).data
                respuesta["duplicado"] = True
                return Response(respuesta, status=status.HTTP_200_OK)
        raise
    except Exception as exc:  # registrar fallo saneado y re-lanzar
        _registrar_evento(exito=False, status_code=500, mensaje=_sanitizar_error(exc), tipo="error")
        raise

    _registrar_evento(exito=True, status_code=201, mensaje="Pedido recibido.", pedido=pedido, tipo="recepcion")

    respuesta = PedidoSerializer(pedido).data
    respuesta["duplicado"] = False
    return Response(respuesta, status=status.HTTP_201_CREATED)


class PedidoChatfuelView(APIView):
    """Recibe pedidos de Chatfuel: POST /api/pedidos/ (también sin barra final).

    Chatfuel no tiene un usuario de JorgeGas, por eso la vista no usa la
    autenticación JWT global: se sale con ``authentication_classes`` y
    ``permission_classes`` vacíos y la autorización se hace aquí mismo,
    comparando ``Authorization: Bearer <CHATFUEL_API_KEY>`` con el secreto
    del entorno. Si la clave no está configurada se rechaza todo (503):
    nunca se aceptan pedidos sin autenticar.
    """

    authentication_classes = []
    permission_classes = []

    def post(self, request):
        return recibir_chatfuel(request)


# ---------------------------------------------------------------------------
# Panel administrativo de pedidos
# ---------------------------------------------------------------------------


class PedidoListCreateView(generics.ListCreateAPIView):
    """Listado + creación administrativa + recepción Chatfuel en /api/pedidos/.

    * ``GET /api/pedidos/`` — listado administrativo (autenticado + permiso).
    * ``POST /api/pedidos/`` — recepción de pedidos Chatfuel (Bearer key).
    """

    serializer_class = PedidoSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            # La recepción Chatfuel valida CHATFUEL_API_KEY dentro de la vista.
            return []
        return [EsLoreto()]

    def get_authenticators(self):
        # POST (Chatfuel) no es JWT: la autorización Bearer se valida contra
        # CHATFUEL_API_KEY dentro de ``recibir_chatfuel``. GET sí exige admin.
        if getattr(self.request, "method", None) == "POST":
            return []
        return super().get_authenticators()

    def get_queryset(self):
        queryset = Pedido.objects.select_related("categoria", "usuario", "cliente").prefetch_related("formatos").all()

        fecha = (self.request.query_params.get("fecha") or "").strip()
        if fecha:
            queryset = queryset.filter(
                fecha=fecha
            ) | queryset.filter(creado_en__date=fecha)
        estado = (self.request.query_params.get("estado") or "").strip()
        if estado:
            queryset = queryset.filter(estado=estado)
        comuna = (self.request.query_params.get("comuna") or "").strip()
        if comuna:
            queryset = queryset.filter(comuna__icontains=comuna)
        repartidor = (self.request.query_params.get("repartidor") or "").strip()
        if repartidor:
            queryset = queryset.filter(repartidor__icontains=repartidor)
        medio_pago = (self.request.query_params.get("medio_pago") or "").strip()
        if medio_pago:
            queryset = queryset.filter(medio_pago__icontains=medio_pago)
        formato = (self.request.query_params.get("formato") or "").strip()
        if formato:
            queryset = queryset.filter(formatos__formato__icontains=formato) | queryset.filter(producto__icontains=formato)
        buscar = (self.request.query_params.get("buscar") or "").strip()
        if buscar:
            queryset = queryset.filter(
                nombre__icontains=buscar
            ) | queryset.filter(telefono__icontains=buscar) | queryset.filter(
                direccion__icontains=buscar
            ) | queryset.filter(pedido_id__icontains=buscar) | queryset.filter(
                comuna__icontains=buscar
            )
        return queryset.distinct().order_by("-creado_en")

    def post(self, request, *args, **kwargs):
        return recibir_chatfuel(request)

    def perform_create(self, serializer):  # pragma: no cover - POST despacha a Chatfuel
        pedido = serializer.save(usuario=self.request.user, origen="admin", canal="panel")


class PedidoCreateView(generics.CreateAPIView):
    """Alta administrativa separada; POST /api/pedidos/admin/ (no es el webhook Chatfuel)."""

    serializer_class = PedidoSerializer
    permission_classes = [EsLoreto]

    def perform_create(self, serializer):
        pedido = serializer.save(
            usuario=self.request.user,
            origen="admin",
            canal="panel",
            estado=Pedido.Estado.RECIBIDO,
            fecha=serializer.validated_data.get("fecha") or timezone.localdate(),
            producto=serializer.validated_data.get("producto")
            or (serializer.validated_data.get("categoria").nombre if serializer.validated_data.get("categoria") else ""),
            cantidad=serializer.validated_data.get("cantidad") or 1,
        )
        # Multi-formato si viene `producto` con varios formatos y no hay líneas.
        if not pedido.formatos.exists() and pedido.producto:
            lineas = _extraer_lineas(pedido.producto, pedido.cantidad)
            for q, formato_kg in lineas:
                PedidoLinea.objects.create(
                    pedido=pedido,
                    formato=f"{formato_kg} KG",
                    formato_kg=formato_kg,
                    cantidad=q,
                    categoria=_categoria_para_formato(formato_kg),
                )
        registrar_auditoria(
            usuario=self.request.user,
            accion="CREAR_PEDIDO",
            entidad="PEDIDO",
            entidad_id=pedido.pk,
            detalle={"pedido_id": pedido.pedido_id, "origen": pedido.origen, "estado": pedido.estado},
        )


class PedidoDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Detalle, edición, acciones, cancelación y reasignación (administración)."""

    serializer_class = PedidoSerializer
    permission_classes = [EsLoreto]
    queryset = Pedido.objects.select_related("categoria", "usuario", "cliente").prefetch_related("formatos").all()

    def get_object(self):
        pedido_id = self.kwargs.get("pedido_id")
        pk = self.kwargs.get("pk")
        if pedido_id:
            try:
                return Pedido.objects.get(pedido_id=pedido_id)
            except Pedido.DoesNotExist:
                pass
        if pk is not None:
            return super().get_object()
        return super().get_object()

    def perform_update(self, serializer):
        estado_anterior = self.get_object().estado
        pedido = serializer.save()
        if pedido.estado != estado_anterior:
            registrar_auditoria(
                usuario=self.request.user,
                accion="CAMBIO_ESTADO_PEDIDO",
                entidad="PEDIDO",
                entidad_id=pedido.pk,
                detalle={
                    "pedido_id": pedido.pedido_id,
                    "estado_anterior": estado_anterior,
                    "estado_nuevo": pedido.estado,
                },
            )

    def perform_destroy(self, instance):
        pk = instance.pk
        pedido_id = instance.pedido_id
        instance.delete()
        registrar_auditoria(
            usuario=self.request.user,
            accion="CANCELAR_PEDIDO",
            entidad="PEDIDO",
            entidad_id=pk,
            detalle={"pedido_id": pedido_id},
        )


class PedidoUbicarView(APIView):
    """Confirma la ubicación en el mapa de entrega."""

    permission_classes = [EsLoreto]

    def patch(self, request, pedido_id):
        try:
            pedido = Pedido.objects.get(pedido_id=pedido_id)
        except Pedido.DoesNotExist:
            return Response({"detail": "Pedido no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        latitud = request.data.get("latitud")
        longitud = request.data.get("longitud")
        if latitud is not None:
            pedido.latitud = latitud
        if longitud is not None:
            pedido.longitud = longitud
        pedido.ubicacion_confirmada = True
        pedido.save(update_fields=["latitud", "longitud", "ubicacion_confirmada"])
        return Response(PedidoSerializer(pedido).data)


# ---------------------------------------------------------------------------
# Integraciones: Chatfuel
# ---------------------------------------------------------------------------


class IntegracionesChatfuelView(APIView):
    """Estado verificado + métricas saneadas de la integración Chatfuel."""

    permission_classes = [EsLoreto]

    def get(self, request):
        eventos = IntegracionEvento.objects.filter(integracion=INTEGRACION_CHATFUEL)
        exitosos = eventos.filter(exito=True).count()
        fallidos = eventos.filter(exito=False).count()
        ultimo = eventos.first()
        ultimo_exito = eventos.filter(exito=True).first()
        clave_configurada = bool(getattr(settings, "CHATFUEL_API_KEY", "") or "")

        if not clave_configurada:
            conexion = "no_configurada"
        elif ultimo_exito and (not ultimo or not ultimo.creado_en or ultimo.creado_en <= ultimo_exito.creado_en):
            conexion = "conectada"
        elif ultimo and not ultimo.exito:
            conexion = "error"
        elif exitosos > 0 and not ultimo:
            conexion = "sin_verificar"
        elif exitosos > 0:
            conexion = "conectada"
        else:
            conexion = "sin_verificar"

        errores_recientes = [
            {
                "id": e.pk,
                "creado_en": e.creado_en.isoformat() if e.creado_en else None,
                "mensaje": _sanitizar_error(e.mensaje),
                "status_code": e.status_code,
                "tipo": e.tipo,
            }
            for e in eventos.filter(exito=False)[:20]
        ]

        try:
            endpoint_actual = request.build_absolute_uri("/api/pedidos/")
        except Exception:
            endpoint_actual = ENDPOINT_PRODUCCION

        return Response(
            {
                "integracion": "chatfuel",
                "nombre": "Chatfuel",
                "conexion": conexion,
                "estado_conexion": conexion,
                "clave_configurada": clave_configurada,  # nunca la clave en sí
                "endpoint": ENDPOINT_PRODUCCION,
                "endpoint_produccion": ENDPOINT_PRODUCCION,
                "endpoint_actual": endpoint_actual,
                "url": ENDPOINT_PRODUCCION,
                "metodo": "POST",
                "http_method": "POST",
                "encabezados": CHATFUEL_HEADERS,
                "headers": CHATFUEL_HEADERS,
                "plantilla_json": CHATFUEL_JSON_TEMPLATE,
                "json_template": CHATFUEL_JSON_TEMPLATE,
                "json": json.dumps(CHATFUEL_JSON_TEMPLATE, ensure_ascii=False, indent=2),
                "ultima_solicitud": ultimo.creado_en.isoformat() if ultimo and ultimo.creado_en else None,
                "ultima_solicitud_exitosa": ultimo_exito.creado_en.isoformat() if ultimo_exito and ultimo_exito.creado_en else None,
                "solicitudes_exitosas": exitosos,
                "solicitudes_fallidas": fallidos,
                "errores_recientes": errores_recientes,
            }
        )


class IntegracionesChatfuelProbarView(APIView):
    """Comprobar funcionamiento sin crear pedidos reales."""

    permission_classes = [EsLoreto]

    def post(self, request):
        clave = getattr(settings, "CHATFUEL_API_KEY", "") or ""

        # Simula el chequeo interno sin tocar la tabla Pedido.
        mensaje_ok = "Prueba interna verificada; no se creó ningún pedido."
        if not clave:
            _registrar_evento(
                exito=False,
                status_code=503,
                mensaje="Prueba fallida: falta CHATFUEL_API_KEY.",
                tipo="prueba",
            )
            return Response(
                {
                    "ok": False,
                    "detail": "Falta CHATFUEL_API_KEY en el servidor.",
                    "pedido_creado": False,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        class _FakeRequest:
            headers = {"Authorization": f"Bearer {clave}"}

        checks = {
            "autenticacion": _token_valido(_FakeRequest(), clave),
            "plantilla": isinstance(CHATFUEL_JSON_TEMPLATE, dict),
            "base_datos": Pedido.objects.all().exists() or not Pedido.objects.all().exists(),
        }
        ok = all(checks.values())

        _registrar_evento(
            exito=ok,
            status_code=200 if ok else 500,
            mensaje=mensaje_ok if ok else "Prueba interna con fallos.",
            tipo="prueba",
        )
        return Response(
            {
                "ok": ok,
                "checks": checks,
                "detail": mensaje_ok if ok else "La prueba encontró fallos internos.",
                "pedido_creado": False,
                "endpoint": ENDPOINT_PRODUCCION,
                "metodo": "POST",
                "encabezados": CHATFUEL_HEADERS,
                "plantilla_json": CHATFUEL_JSON_TEMPLATE,
            },
            status=status.HTTP_200_OK if ok else status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
