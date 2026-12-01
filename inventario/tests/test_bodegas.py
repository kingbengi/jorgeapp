import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from inventario import services
from inventario.models import Bodega, MovimientoInventario
from users.models import Rol, User, UserRol


def _usuario(email, admin=False, password="Password12345!"):
    user = User.objects.create_user(email=email, password=password, nombre="Operario")
    if admin:
        rol, _ = Rol.objects.get_or_create(nombre="ADMIN")
        UserRol.objects.create(user=user, rol=rol)
    return user


def _cliente(email, password="Password12345!"):
    client = APIClient()
    token = client.post(
        "/api/auth/token/", {"email": email, "password": password}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


@pytest.fixture
def bodeguero():
    return _usuario("bodeguero-bodegas@jorgegas.cl")


@pytest.fixture
def administrador():
    return _usuario("admin-bodegas@jorgegas.cl", admin=True, password="Admin12345!")


@pytest.mark.django_db
class TestBodegasAPI:
    def test_operario_no_puede_crear_bodega(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.post("/api/inventario/bodegas/", {"nombre": "Bodega Norte"}, format="json")
        assert response.status_code == 403
        assert Bodega.objects.count() == 0

    def test_admin_crea_bodega_y_queda_en_auditoria(self, administrador):
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            "/api/inventario/bodegas/",
            {"nombre": "Bodega Norte", "codigo": "norte", "direccion": "Av. Central 123"},
            format="json",
        )
        assert response.status_code == 201
        assert response.data["nombre"] == "Bodega Norte"
        assert AuditoriaLog.objects.filter(accion="CREAR_BODEGA", entidad="BODEGA").exists()

    def test_listado_de_bodegas_para_operario(self, bodeguero):
        Bodega.objects.create(nombre="Bodega Central")
        client = _cliente(bodeguero.email)
        response = client.get("/api/inventario/bodegas/")
        assert response.status_code == 200
        assert len(response.data) == 1


@pytest.mark.django_db
class TestMovimientosPorBodega:
    def test_registrar_movimiento_con_bodega_y_filtrar(self, bodeguero):
        bodega = Bodega.objects.create(nombre="Bodega Sur", codigo="sur")
        hoy = timezone.localdate()
        movimiento = services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_COMPRA,
            categoria="5KG",
            cantidad=2,
            usuario=bodeguero,
            bodega=bodega,
        )
        assert movimiento.bodega == bodega

        client = _cliente(bodeguero.email)
        response = client.get(f"/api/inventario/movimientos/?bodega={bodega.pk}")
        assert response.status_code == 200
        assert len(response.data) == 1
        assert response.data[0]["bodega_nombre"] == "Bodega Sur"

        otra = client.get(f"/api/inventario/movimientos/?bodega=sur")
        assert len(otra.data) == 1

        sin_bodega = client.get("/api/inventario/movimientos/?bodega=norte")
        assert len(sin_bodega.data) == 0

    def test_registro_rapido_de_jornada_es_atomico(self, administrador):
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            "/api/inventario/jornadas/registro-rapido/",
            {
                "fecha": timezone.localdate().isoformat(),
                "estado": "LLENO",
                "filas": [
                    {
                        "categoria": "5KG",
                        "inicial": 2,
                        "compras": 3,
                        "ventas": 1,
                        "mermas": 1,
                    }
                ],
                "observaciones": "Carga del turno",
            },
            format="json",
        )
        assert response.status_code == 201
        assert response.data["resumen"] == {
            "entradas": 2,
            "compras": 3,
            "ventas": 1,
            "mermas": 1,
        }
        assert len(response.data["movimientos"]) == 4
        fila = next(
            f for f in services.detalle_inventario(timezone.localdate())["categorias"]
            if f["categoria"] == "5KG"
        )
        assert fila["inicial"] == 2
        assert fila["inicial_lleno"] == 2
        assert fila["final_lleno"] == 3
        assert AuditoriaLog.objects.filter(accion="REGISTRO_JORNADA_RAPIDA").exists()

    def test_registro_rapido_rechaza_venta_sin_stock_y_no_crea_movimientos(self, bodeguero):
        total = MovimientoInventario.objects.count()
        client = _cliente(bodeguero.email)
        response = client.post(
            "/api/inventario/jornadas/registro-rapido/",
            {
                "fecha": timezone.localdate().isoformat(),
                "estado": "LLENO",
                "filas": [{"categoria": "11KG", "compras": 1, "ventas": 5}],
            },
            format="json",
        )
        assert response.status_code == 400
        assert MovimientoInventario.objects.count() == total

    def test_registro_rapido_rechaza_ventas_en_vacios(self, administrador):
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            "/api/inventario/jornadas/registro-rapido/",
            {
                "fecha": timezone.localdate().isoformat(),
                "estado": "VACIO",
                "filas": [{"categoria": "15KG", "inicial": 3, "ventas": 1}],
            },
            format="json",
        )
        assert response.status_code == 400
        assert "ventas" in response.data

    def test_solo_admin_puede_ingresar_inventario_inicial(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.post(
            "/api/inventario/jornadas/registro-rapido/",
            {
                "fecha": timezone.localdate().isoformat(),
                "estado": "LLENO",
                "filas": [{"categoria": "5KG", "inicial": 2}],
            },
            format="json",
        )
        assert response.status_code == 403
        assert "inventario inicial" in response.data["detalle"].lower()

    def test_movimientos_historicos_sin_bodega_conservan_saldo(self, bodeguero):
        services.registrar_movimiento(
            fecha=timezone.localdate(),
            tipo=services.TIPO_COMPRA,
            categoria="11KG",
            cantidad=4,
            usuario=bodeguero,
        )
        movimiento = MovimientoInventario.objects.first()
        assert movimiento.bodega is None
        assert services.detalle_inventario(timezone.localdate())["inventario"]["final"] == 4
