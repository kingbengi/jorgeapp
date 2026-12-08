import pytest
from rest_framework.test import APIClient

from pedidos.models import Pedido

CLAVE = "clave-de-pruebas-chatfuel"
URL_CON_BARRA = "/api/pedidos/"
URL_SIN_BARRA = "/api/pedidos"


@pytest.fixture(autouse=True)
def _clave_chatfuel(settings):
    settings.CHATFUEL_API_KEY = CLAVE


def _cliente():
    return APIClient()


def _enviar(client, url, payload):
    return client.post(
        url,
        payload,
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {CLAVE}",
    )


PAYLOAD_CANONICO = {
    "nombre": "María González",
    "telefono": "+56912345678",
    "correo": "maria@example.cl",
    "direccion": "Av. Siempre Viva 123",
    "comuna": "Ñuñoa",
    "producto": "Cilindro 11 kg",
    "cantidad": 2,
    "notas": "Entregar después de las 18:00",
    "metodo_pago": "transferencia",
}


@pytest.mark.django_db
class TestPedidosChatfuel:
    def test_post_con_barra_final_crea_pedido(self):
        response = _enviar(_cliente(), URL_CON_BARRA, PAYLOAD_CANONICO)

        assert response.status_code == 201
        pedido = Pedido.objects.get()
        assert pedido.nombre == "María González"
        assert pedido.telefono == "+56912345678"
        assert pedido.correo == "maria@example.cl"
        assert pedido.direccion == "Av. Siempre Viva 123"
        assert pedido.comuna == "Ñuñoa"
        assert pedido.producto == "Cilindro 11 kg"
        assert pedido.cantidad == 2
        assert pedido.notas == "Entregar después de las 18:00"
        assert pedido.origen == "chatfuel"
        assert pedido.estado == Pedido.Estado.RECIBIDO
        # El cuerpo original completo queda guardado, campo desconocido incluido.
        assert pedido.datos["metodo_pago"] == "transferencia"
        assert response.data["id"] == pedido.pk

    def test_post_sin_barra_final_tambien_crea_pedido(self):
        # URL que Chatfuel ya tenía configurada y devolvía 404.
        response = _enviar(_cliente(), URL_SIN_BARRA, PAYLOAD_CANONICO)

        assert response.status_code == 201
        assert Pedido.objects.count() == 1

    def test_sin_token_es_401_y_no_crea_pedido(self):
        response = _cliente().post(URL_CON_BARRA, PAYLOAD_CANONICO, format="json")

        assert response.status_code == 401
        assert Pedido.objects.count() == 0

    def test_token_incorrecto_es_401(self):
        response = _cliente().post(
            URL_CON_BARRA,
            PAYLOAD_CANONICO,
            format="json",
            HTTP_AUTHORIZATION="Bearer clave-equivocada",
        )

        assert response.status_code == 401
        assert Pedido.objects.count() == 0

    def test_esquema_distinto_de_bearer_es_401(self):
        response = _cliente().post(
            URL_CON_BARRA,
            PAYLOAD_CANONICO,
            format="json",
            HTTP_AUTHORIZATION=CLAVE,
        )

        assert response.status_code == 401
        assert Pedido.objects.count() == 0

    def test_sin_clave_configurada_es_503(self, settings):
        settings.CHATFUEL_API_KEY = ""
        # Nunca se aceptan pedidos sin autenticar: con la clave vacía el
        # endpoint falla cerrado aunque el cliente envíe algún Bearer.
        response = _enviar(_cliente(), URL_CON_BARRA, PAYLOAD_CANONICO)

        assert response.status_code == 503
        assert Pedido.objects.count() == 0

    def test_acepta_alias_en_ingles_y_cantidad_como_texto(self):
        payload = {
            "Name": "Juan Pérez",
            "Phone Number": "+56987654321",
            "Address": "Calle Falsa 456",
            "Ciudad": "Providencia",
            "tipo_cilindro": "11 kg",
            "qty": "3",
            "message": "Llamar antes de llegar",
            "user_id": 998877,
        }

        response = _enviar(_cliente(), URL_CON_BARRA, payload)

        assert response.status_code == 201
        pedido = Pedido.objects.get()
        assert pedido.nombre == "Juan Pérez"
        assert pedido.telefono == "+56987654321"
        assert pedido.direccion == "Calle Falsa 456"
        assert pedido.comuna == "Providencia"
        assert pedido.producto == "11 kg"
        assert pedido.cantidad == 3
        assert pedido.notas == "Llamar antes de llegar"
        assert pedido.external_id == "998877"

    def test_acepta_claves_desconocidas_y_las_conserva_en_datos(self):
        response = _enviar(
            _cliente(), URL_CON_BARRA, {"campo_raro": "x", "otro": 123}
        )

        assert response.status_code == 201
        pedido = Pedido.objects.get()
        assert pedido.datos == {"campo_raro": "x", "otro": 123}

    def test_cuerpo_vacio_es_400(self):
        response = _enviar(_cliente(), URL_CON_BARRA, {})

        assert response.status_code == 400
        assert Pedido.objects.count() == 0

    def test_get_requiere_auth_administrativa(self):
        # GET /api/pedidos/ ahora lista pedidos para administración; la clave
        # de Chatfuel (no JWT administrativo) no alcanza. Cobertura del
        # listado administrativo vive en pedidos/tests/test_central_pedidos.py.
        response = _cliente().get(
            URL_CON_BARRA, HTTP_AUTHORIZATION=f"Bearer {CLAVE}"
        )

        assert response.status_code == 401
