"""Pruebas de la Central de Pedidos + integración Chatfuel."""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from inventario.models import CategoriaCilindro
from pedidos.models import Cliente, IntegracionEvento, Pedido, PedidoLinea
from users.services import LORETO_EMAIL, LORETO_USERNAME

CLAVE = "clave-de-pruebas-chatfuel"
URL = "/api/pedidos/"
URL_ADMIN = "/api/pedidos/admin/"
URL_INTEGRACIONES = "/api/pedidos/integraciones/chatfuel/"
URL_PROBAR = "/api/pedidos/integraciones/chatfuel/probar/"


@pytest.fixture(autouse=True)
def _clave_chatfuel(settings):
    settings.CHATFUEL_API_KEY = CLAVE


def _cliente_chatfuel():
    return APIClient()


def _cliente_loreto():
    from users.models import User

    usuario, _ = User.objects.get_or_create(
        username=LORETO_USERNAME,
        defaults={"email": LORETO_EMAIL, "nombre": "Loreto"},
    )
    usuario.email = LORETO_EMAIL
    usuario.debe_cambiar_password = False
    usuario.is_active = True
    usuario.save()
    client = APIClient()
    client.force_authenticate(usuario)
    return client


def _cliente_no_permitido():
    from users.models import User

    usuario = User.objects.create_user(
        username="otro.operario",
        email="otro.operario@jorgegas.cl",
        password="clave-super-secreta-123",
    )
    client = APIClient()
    client.force_authenticate(usuario)
    return client


def _categoria(formato=5):
    return CategoriaCilindro.objects.create(
        slug=f"{formato}kg", nombre=f"{formato} KG", activo=True
    )


PAYLOAD_MISION = {
    "nombre": "Ana Torres",
    "telefono": "+56911112222",
    "producto": "Cilindro 5 kg",
    "cantidad": "1",
    "direccion": "Calle Uno 123",
    "comuna": "Ñuñoa",
    "medio_pago": "transferencia",
}


def _post(client, payload, clave=CLAVE, url=URL, headers=None):
    encabezados = dict(headers or {})
    if clave is not None:
        encabezados["HTTP_AUTHORIZATION"] = f"Bearer {clave}"
    return client.post(url, payload, format="json", **encabezados)


# ---------------------------------------------------------------------------
# Recepción Chatfuel
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestRecepcionChatfuel:
    def test_payload_mision_crea_pedido_con_todos_los_campos(self):
        response = _post(_cliente_chatfuel(), PAYLOAD_MISION)

        assert response.status_code == 201, response.data
        pedido = Pedido.objects.get()
        assert pedido.nombre == "Ana Torres"
        assert pedido.telefono == "+56911112222"
        assert pedido.producto == "Cilindro 5 kg"
        assert pedido.cantidad == 1
        assert pedido.direccion == "Calle Uno 123"
        assert pedido.comuna == "Ñuñoa"
        assert pedido.medio_pago == "transferencia"
        assert pedido.origen == "chatfuel"
        assert pedido.canal == "whatsapp"
        assert pedido.estado == Pedido.Estado.RECIBIDO
        assert pedido.pedido_id.startswith("JG-")
        assert pedido.pedido_id == pedido.pedido_id
        assert pedido.creado_en is not None
        assert pedido.fecha == timezone.localdate()
        assert pedido.datos["nombre"] == "Ana Torres"
        # Salida normalizada para el panel.
        assert response.data["numero_pedido"] == pedido.pedido_id
        assert response.data["nombre"] == "Ana Torres"
        assert response.data["medio_pago"] == "transferencia"
        assert response.data["comuna"] == "Ñuñoa"

    def test_medio_pago_alias_metodo_pago(self):
        payload = {**PAYLOAD_MISION, "metodo_pago": "efectivo"}
        payload.pop("medio_pago")
        response = _post(_cliente_chatfuel(), payload)
        assert response.status_code == 201
        assert Pedido.objects.get().medio_pago == "efectivo"

    @pytest.mark.parametrize("cantidad", ["abc", "1.5", "-1", "0", "-3", "x5", 0, -1, 1.5])
    def test_cantidad_invalida_es_400(self, cantidad):
        response = _post(_cliente_chatfuel(), {**PAYLOAD_MISION, "cantidad": cantidad})
        assert response.status_code == 400
        assert Pedido.objects.count() == 0

    def test_cantidad_como_texto_valida(self):
        response = _post(_cliente_chatfuel(), {**PAYLOAD_MISION, "cantidad": "2"})
        assert response.status_code == 201
        assert Pedido.objects.get().cantidad == 2

    def test_correo_invalido_es_400_si_viene(self):
        response = _post(_cliente_chatfuel(), {**PAYLOAD_MISION, "correo": "no-es-correo"})
        assert response.status_code == 400
        assert Pedido.objects.count() == 0

    def test_origen_estado_y_datos_no_los_controla_el_cliente_externo(self):
        response = _post(
            _cliente_chatfuel(),
            {
                **PAYLOAD_MISION,
                "origen": "malicioso",
                "estado": "ENTREGADO",
                "datos": {"hackeado": True},
                "canal": "otro",
            },
        )
        assert response.status_code == 201
        pedido = Pedido.objects.get()
        assert pedido.origen == "chatfuel"
        assert pedido.canal == "whatsapp"
        assert pedido.estado == Pedido.Estado.RECIBIDO
        assert pedido.datos.get("origen") == "malicioso"  # original, no aplicado
        assert pedido.datos.get("hackeado") is None

    # ---------------------------- idempotencia ----------------------------
    def test_idempotency_key_header_evita_duplicados(self):
        cliente = _cliente_chatfuel()
        r1 = _post(cliente, PAYLOAD_MISION, headers={"HTTP_X_IDEMPOTENCY_KEY": "compra-123"})
        r2 = _post(cliente, PAYLOAD_MISION, headers={"HTTP_X_IDEMPOTENCY_KEY": "compra-123"})
        assert r1.status_code == 201
        assert r2.status_code == 200
        assert Pedido.objects.count() == 1
        assert r2.data["id"] == r1.data["id"]
        assert r2.data["duplicado"] is True

    def test_idempotency_key_generico_header_evita_duplicados(self):
        cliente = _cliente_chatfuel()
        _post(cliente, PAYLOAD_MISION, headers={"HTTP_IDEMPOTENCY_KEY": "abc-9"})
        _post(cliente, PAYLOAD_MISION, headers={"HTTP_IDEMPOTENCY_KEY": "abc-9"})
        assert Pedido.objects.count() == 1

    def test_external_id_es_clave_idempotencia_estable(self):
        cliente = _cliente_chatfuel()
        payload = {**PAYLOAD_MISION, "external_id": "conv-777"}
        _post(cliente, payload)
        r = _post(cliente, payload)
        assert r.status_code == 200
        assert Pedido.objects.count() == 1

    def test_order_id_es_clave_idempotencia(self):
        cliente = _cliente_chatfuel()
        payload = {**PAYLOAD_MISION, "order_id": "ORD-42"}
        _post(cliente, payload)
        _post(cliente, payload)
        assert Pedido.objects.count() == 1

    def test_mismo_cliente_puede_hacer_multiples_compras(self):
        """Sin clave por compra, compras idénticas de un recurrente NO se descartan."""
        cliente = _cliente_chatfuel()
        _post(cliente, PAYLOAD_MISION)
        _post(cliente, PAYLOAD_MISION)
        assert Pedido.objects.count() == 2
        assert Cliente.objects.count() == 1  # cliente recurrente emparejado por teléfono

    # ------------------------- multi formatos -----------------------------
    def test_pedido_con_varios_formatos_de_cilindros(self):
        _categoria(5)
        _categoria(11)
        response = _post(
            _cliente_chatfuel(),
            {**PAYLOAD_MISION, "producto": "2x5 kg + 1x11 kg", "cantidad": ""},
        )
        assert response.status_code == 201, response.data
        pedido = Pedido.objects.get()
        lineas = {(l.formato_kg, l.cantidad) for l in pedido.formatos.all()}
        assert (5, 2) in lineas
        assert (11, 1) in lineas
        assert pedido.cantidad == 3
        # Salida `formatos`.
        formatos = response.data["formatos"]
        assert len(formatos) == 2

    def test_varios_formatos_con_cantidad_por_formato(self):
        payload = {
            **PAYLOAD_MISION,
            "producto": "5 kg + 11 kg",
            "cantidad": "1 + 1",
        }
        response = _post(_cliente_chatfuel(), payload)
        assert response.status_code == 201, response.data
        pedido = Pedido.objects.get()
        lineas = sorted((l.formato_kg, l.cantidad) for l in pedido.formatos.all())
        assert lineas == [(5, 1), (11, 1)]
        assert pedido.cantidad == 2

    def test_producto_simple_formato_kg(self):
        response = _post(
            _cliente_chatfuel(),
            {**PAYLOAD_MISION, "producto": "11 kg", "cantidad": 2},
        )
        assert response.status_code == 201
        pedido = Pedido.objects.get()
        assert pedido.formatos.count() == 1
        linea = pedido.formatos.first()
        assert linea.formato_kg == 11
        assert linea.cantidad == 2


# ---------------------------------------------------------------------------
# Seguridad
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestSeguridad:
    def test_sin_token_401(self):
        assert _post(_cliente_chatfuel(), PAYLOAD_MISION, clave=None).status_code == 401
        assert Pedido.objects.count() == 0

    def test_token_incorrecto_401(self):
        assert _post(_cliente_chatfuel(), PAYLOAD_MISION, clave="equivocado").status_code == 401
        assert Pedido.objects.count() == 0

    def test_sin_clave_configurada_503(self, settings):
        settings.CHATFUEL_API_KEY = ""
        assert _post(_cliente_chatfuel(), PAYLOAD_MISION, clave="x").status_code == 503
        assert Pedido.objects.count() == 0

    def test_get_sin_autenticacion_401(self):
        Pedido.objects.create(nombre="X", direccion="Y", comuna="Z", producto="5 kg", cantidad=1, fecha=timezone.localdate())
        response = _cliente_chatfuel().get(URL)
        assert response.status_code == 401
        assert "nombre" not in response.content.decode() or b"X" not in response.content

    def test_usuario_no_autorizado_403_o_401_en_admin(self):
        cliente = _cliente_no_permitido()
        response = cliente.get(URL)
        assert response.status_code in (401, 403)
        r2 = cliente.post(URL_ADMIN, PAYLOAD_MISION, format="json")
        assert r2.status_code in (401, 403)
        # integraciones también protegidas
        assert cliente.get(URL_INTEGRACIONES).status_code in (401, 403)
        assert cliente.post(URL_PROBAR).status_code in (401, 403)

    def test_informacion_personal_no_expuesta_a_externos(self):
        _post(_cliente_chatfuel(), PAYLOAD_MISION)
        pedido = Pedido.objects.get()
        respuesta = _cliente_chatfuel().get(URL + f"{pedido.pk}/")  # solo clave Chatfuel
        assert respuesta.status_code in (401, 403)

    def test_errores_registrados_sin_info_confidencial(self):
        _post(_cliente_chatfuel(), PAYLOAD_MISION, clave="equivocado")
        evento = IntegracionEvento.objects.filter(exito=False).first()
        assert evento is not None
        cuerpo_evento = " ".join([evento.mensaje, evento.tipo, evento.integracion])
        assert "Ana Torres" not in cuerpo_evento
        assert "+56911112222" not in cuerpo_evento
        assert "Calle Uno 123" not in cuerpo_evento


# ---------------------------------------------------------------------------
# Central de pedidos (administración)
# ---------------------------------------------------------------------------


def _crear_pedido(**overrides):
    hoy = timezone.localdate()
    datos = {
        "nombre": "María González",
        "telefono": "+56933334444",
        "direccion": "Av. Siempre Viva 123",
        "comuna": "Providencia",
        "medio_pago": "efectivo",
        "producto": "11 kg",
        "cantidad": 1,
        "fecha": hoy,
        "total": 10000,
        "repartidor": "",
        "estado": Pedido.Estado.RECIBIDO,
        "origen": "chatfuel",
        "canal": "whatsapp",
    }
    datos.update(overrides)
    return Pedido.objects.create(**datos)


@pytest.mark.django_db
class TestCentralPedidos:
    def test_get_listado_admin(self):
        _crear_pedido()
        response = _cliente_loreto().get(URL)
        assert response.status_code == 200
        filas = response.data["results"] if isinstance(response.data, dict) and "results" in response.data else response.data
        assert len(filas) == 1
        fila = filas[0]
        for campo in (
            "pedido_id", "numero_pedido", "nombre", "telefono", "direccion",
            "comuna", "medio_pago", "producto", "cantidad", "total",
            "repartidor", "estado", "creado_en", "fecha", "origen",
        ):
            assert campo in fila

    def test_crear_admin(self):
        _categoria(5)
        cliente = _cliente_loreto()
        response = cliente.post(
            URL_ADMIN,
            {**PAYLOAD_MISION, "fecha": timezone.localdate().isoformat(), "producto": "5 kg"},
            format="json",
        )
        assert response.status_code == 201, response.data
        pedido = Pedido.objects.get()
        assert pedido.origen == "admin"
        assert pedido.canal == "panel"
        assert pedido.formatos.count() == 1

    def test_ver_editar_y_acciones(self):
        pedido = _crear_pedido()
        cliente = _cliente_loreto()
        url = URL + f"{pedido.pk}/"

        r = cliente.get(url)
        assert r.status_code == 200

        # Editar pedido
        r = cliente.patch(url, {"nombre": "Nombre Editado", "comuna": "Maipú", "total": 15000}, format="json")
        assert r.status_code == 200
        pedido.refresh_from_db()
        assert pedido.nombre == "Nombre Editado"
        assert pedido.comuna == "Maipú"
        assert float(pedido.total) == 15000.0

        # Confirmar
        assert cliente.patch(url, {"estado": Pedido.Estado.CONFIRMADO}, format="json").status_code == 200
        pedido.refresh_from_db(); assert pedido.estado == Pedido.Estado.CONFIRMADO

        # Asignar repartidor
        r = cliente.patch(url, {"repartidor": "Ramón"}, format="json")
        assert r.status_code == 200
        pedido.refresh_from_db(); assert pedido.repartidor == "Ramón"

        # Marcar en reparto
        cliente.patch(url, {"estado": Pedido.Estado.EN_REPARTO}, format="json")
        pedido.refresh_from_db(); assert pedido.estado == Pedido.Estado.EN_REPARTO

        # Marcar entregado
        cliente.patch(url, {"estado": Pedido.Estado.ENTREGADO}, format="json")
        pedido.refresh_from_db(); assert pedido.estado == Pedido.Estado.ENTREGADO

        # Cancelar
        cliente.patch(url, {"estado": Pedido.Estado.CANCELADO}, format="json")
        pedido.refresh_from_db(); assert pedido.estado == Pedido.Estado.CANCELADO

    def test_cancelar_no_borra_pedido(self):
        pedido = _crear_pedido()
        r = _cliente_loreto().patch(URL + f"{pedido.pk}/", {"estado": Pedido.Estado.CANCELADO}, format="json")
        assert r.status_code == 200
        pedido.refresh_from_db(); assert pedido.estado == Pedido.Estado.CANCELADO

    # ------------------------------- filtros ------------------------------
    def test_filtros(self):
        hoy = timezone.localdate()
        _crear_pedido(nombre="Carlos", comuna="Ñuñoa", medio_pago="efectivo", producto="5 kg", repartidor="Juan", estado=Pedido.Estado.CONFIRMADO, fecha=hoy - timedelta(days=1))
        _crear_pedido(nombre="Pedro", comuna="Maipú", medio_pago="transferencia", producto="11 kg", repartidor="Rosa", estado=Pedido.Estado.ENTREGADO, fecha=hoy)

        cliente = _cliente_loreto()

        def filtrar(params):
            response = cliente.get(URL, params)
            assert response.status_code == 200
            datos = response.data
            return datos["results"] if isinstance(datos, dict) and "results" in datos else datos

        assert len(filtrar({"comuna": "Maip"})) == 1
        assert len(filtrar({"medio_pago": "efectivo"})) == 1
        assert len(filtrar({"repartidor": "Rosa"})) == 1
        assert len(filtrar({"estado": Pedido.Estado.ENTREGADO})) == 1
        assert len(filtrar({"formato": "5 kg"})) == 1
        assert len(filtrar({"formato": "11 kg"})) == 1
        # Filtro Fecha: empareja fecha de recepción (creado_en) o entrega (fecha).
        hoy_resultados = filtrar({"fecha": hoy.isoformat()})
        assert len(hoy_resultados) == 2  # recibidos hoy; Pedro también entrega hoy
        ayer_resultados = filtrar({"fecha": (hoy - timedelta(days=1)).isoformat()})
        assert len(ayer_resultados) == 1
        assert ayer_resultados[0]["nombre"] == "Carlos"

    @pytest.mark.parametrize("query", ["nombre", "telefono", "direccion", "pedido_id"])
    def test_buscador(self, query):
        pedido = _crear_pedido(nombre="Juanito", telefono="+56987654321", direccion="Calle Buscable 99")
        valor = {
            "nombre": "Juanito",
            "telefono": "+56987654321",
            "direccion": "Buscable",
            "pedido_id": pedido.pedido_id,
        }[query]
        response = _cliente_loreto().get(URL, {"buscar": valor})
        datos = response.data
        filas = datos["results"] if isinstance(datos, dict) and "results" in datos else datos
        assert len(filas) == 1

    def test_whatsapp_y_datos_de_contacto(self):
        pedido = _crear_pedido(telefono="+56 9 1234 5678")
        response = _cliente_loreto().get(URL + f"{pedido.pk}/")
        telefono = response.data["telefono"]
        digitos = "".join(c for c in telefono if c.isdigit())
        assert digitos.startswith("56")
        assert len(digitos) >= 11


# ---------------------------------------------------------------------------
# Integraciones Chatfuel
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestIntegracionesChatfuel:
    def test_datos_de_tarjeta(self):
        response = _cliente_loreto().get(URL_INTEGRACIONES)
        assert response.status_code == 200
        datos = response.data
        assert datos["nombre"] == "Chatfuel"
        assert datos["endpoint"] == "https://jorgegas.onrender.com/api/pedidos/"
        assert datos["metodo"] == "POST"
        assert datos["http_method"] == "POST"
        encabezados = " ".join(datos["encabezados"])
        assert "Authorization: Bearer" in encabezados
        assert "Content-Type: application/json" in encabezados
        assert CLAVE not in encabezados  # nunca la clave API completa
        assert "{{name}}" in json_dumps(datos["plantilla_json"])
        assert datos["plantilla_json"] == {
            "nombre": "{{name}}",
            "telefono": "{{phone}}",
            "producto": "{{pedido_formato_kg}}",
            "cantidad": "{{pedido_cantidad}}",
            "direccion": "{{pedido_direccion}}",
            "comuna": "{{pedido_comuna}}",
            "medio_pago": "{{pedido_medio_pago}}",
        }
        assert datos["solicitudes_exitosas"] == 0
        assert datos["solicitudes_fallidas"] == 0
        assert datos["conexion"] == "sin_verificar"
        assert datos["clave_configurada"] is True
        assert CLAVE not in json_dumps(datos)  # clave nunca expuesta

    def test_estado_no_configurada(self, settings):
        settings.CHATFUEL_API_KEY = ""
        datos = _cliente_loreto().get(URL_INTEGRACIONES).data
        assert datos["conexion"] == "no_configurada"
        assert datos["clave_configurada"] is False

    def test_metricas_exitosas_y_fallidas(self):
        cliente = _cliente_chatfuel()
        _post(cliente, PAYLOAD_MISION, headers={"HTTP_X_IDEMPOTENCY_KEY": "m1"})
        _post(cliente, PAYLOAD_MISION, clave="malo")
        _post(cliente, {**PAYLOAD_MISION, "cantidad": "abc"})

        datos = _cliente_loreto().get(URL_INTEGRACIONES).data
        assert datos["solicitudes_exitosas"] >= 1
        assert datos["solicitudes_fallidas"] >= 2
        assert datos["ultima_solicitud"] is not None
        assert datos["ultima_solicitud_exitosa"] is not None
        assert datos["conexion"] in ("conectada", "error")
        errores = datos["errores_recientes"]
        assert errores
        for e in errores:
            assert "Ana Torres" not in e["mensaje"]
            assert "+56911112222" not in e["mensaje"]
            assert "Calle Uno 123" not in e["mensaje"]

    def test_prueba_sin_crear_pedidos_reales(self):
        antes = Pedido.objects.count()
        response = _cliente_loreto().post(URL_PROBAR)
        assert response.status_code == 200, response.data
        assert response.data["ok"] is True
        assert response.data["pedido_creado"] is False
        assert Pedido.objects.count() == antes
        # Se registra un evento verificado de tipo prueba, no un pedido.
        assert IntegracionEvento.objects.filter(tipo="prueba", exito=True).exists()

    def test_prueba_sin_clave_503(self, settings):
        settings.CHATFUEL_API_KEY = ""
        antes = Pedido.objects.count()
        response = _cliente_loreto().post(URL_PROBAR)
        assert response.status_code == 503
        assert response.data["pedido_creado"] is False
        assert Pedido.objects.count() == antes


def json_dumps(valor):
    import json

    return json.dumps(valor, ensure_ascii=False)
