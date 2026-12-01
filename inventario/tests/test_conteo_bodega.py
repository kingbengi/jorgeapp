import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from flota.models import Camion
from inventario import services
from inventario.models import CategoriaCilindro, ConteoBodega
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
    return _usuario("conteo-bodeguero@jorgegas.cl")


@pytest.fixture
def administrador():
    return _usuario("conteo-admin@jorgegas.cl", admin=True, password="Admin12345!")


@pytest.mark.django_db
class TestConteoBodegaAPI:
    def test_registrar_conteo_calcula_total_y_audita(self, bodeguero):
        services.obtener_categorias()
        client = _cliente(bodeguero.email)
        response = client.post(
            "/api/inventario/conteos/",
            {
                "fecha": timezone.localdate().isoformat(),
                "categoria": "5KG",
                "salidas_manana": 3,
                "en_bodega": 10,
                "cambios": 2,
                "pallets": 4,
                "camiones_local": 1,
                "observaciones": "Cuadre del turno",
            },
            format="json",
        )
        assert response.status_code == 201
        assert response.data["total"] == 20
        assert response.data["usuario_email"] == bodeguero.email
        assert AuditoriaLog.objects.filter(accion="REGISTRO_CONTEO_BODEGA", entidad="CONTEO_BODEGA").exists()

    def test_registrar_conteo_por_categorias_en_lote(self, bodeguero):
        services.obtener_categorias()
        client = _cliente(bodeguero.email)
        response = client.post(
            "/api/inventario/conteos/",
            {
                "fecha": timezone.localdate().isoformat(),
                "filas": [
                    {"categoria": "5KG", "salidas_manana": 1, "en_bodega": 2, "cambios": 0, "pallets": 1, "camiones_local": 0},
                    {"categoria": "11KG", "salidas_manana": 0, "en_bodega": 3, "cambios": 1, "pallets": 0, "camiones_local": 1},
                ],
            },
            format="json",
        )
        assert response.status_code == 201
        assert len(response.data) == 2
        assert {f["categoria"] for f in response.data} == {"5KG", "11KG"}
        assert sum(f["total"] for f in response.data) == 9
        assert ConteoBodega.objects.count() == 2

        # Un segundo envío actualiza las mismas filas, no las duplica.
        response2 = client.post(
            "/api/inventario/conteos/",
            {
                "fecha": timezone.localdate().isoformat(),
                "filas": [
                    {"categoria": "5KG", "en_bodega": 5},
                    {"categoria": "11KG", "en_bodega": 4},
                ],
            },
            format="json",
        )
        assert response2.status_code == 201
        assert ConteoBodega.objects.count() == 2
        assert ConteoBodega.objects.get(categoria__slug="5KG").en_bodega == 5

    def test_listar_conteos_por_fecha(self, bodeguero):
        hoy = timezone.localdate()
        ConteoBodega.objects.create(fecha=hoy, salidas_manana=1, en_bodega=2)
        ConteoBodega.objects.create(fecha=hoy.fromordinal(hoy.toordinal() - 1), en_bodega=9)
        client = _cliente(bodeguero.email)
        response = client.get(f"/api/inventario/conteos/?fecha={hoy.isoformat()}")
        assert response.status_code == 200
        resultados = response.data.get("results", response.data) if isinstance(response.data, dict) else response.data
        assert len(resultados) == 1
        assert resultados[0]["total"] == 3

    def test_operario_no_puede_editar_conteo(self, bodeguero):
        conteo = ConteoBodega.objects.create(fecha=timezone.localdate(), en_bodega=2)
        client = _cliente(bodeguero.email)
        response = client.patch(
            f"/api/inventario/conteos/{conteo.pk}/", {"en_bodega": 5}, format="json"
        )
        assert response.status_code == 403
        conteo.refresh_from_db()
        assert conteo.en_bodega == 2

    def test_admin_puede_editar_conteo(self, administrador):
        conteo = ConteoBodega.objects.create(fecha=timezone.localdate(), en_bodega=2)
        client = _cliente(administrador.email, "Admin12345!")
        response = client.patch(
            f"/api/inventario/conteos/{conteo.pk}/", {"en_bodega": 8}, format="json"
        )
        assert response.status_code == 200
        conteo.refresh_from_db()
        assert conteo.en_bodega == 8
        assert conteo.total == 8

    def test_camion_en_pana_no_puede_ser_seleccionado_en_salidas(self, bodeguero):
        services.obtener_categorias()
        camion = Camion.objects.create(patente="PANA01", estado=Camion.Estado.PANA, motivo="Motor roto")
        conteo = ConteoBodega.objects.create(
            fecha=timezone.localdate(),
            categoria=CategoriaCilindro.objects.get(slug="5KG"),
        )
        client = _cliente(bodeguero.email)

        respuesta = client.post(
            f"/api/inventario/conteos/{conteo.pk}/salidas/",
            {"camion": camion.pk, "cantidad": 2},
            format="json",
        )
        assert respuesta.status_code == 400
        assert "pana" in str(respuesta.data).lower()
        assert conteo.salidas_camiones.count() == 0

    def test_resumen_muestra_cuanto_tiene_cada_camion_en_terreno(self, bodeguero):
        services.obtener_categorias()
        camion_a = Camion.objects.create(patente="RESU101")
        camion_b = Camion.objects.create(patente="RESU202")
        hoy = timezone.localdate()
        conteo_5 = ConteoBodega.objects.create(
            fecha=hoy, categoria=CategoriaCilindro.objects.get(slug="5KG")
        )
        conteo_11 = ConteoBodega.objects.create(
            fecha=hoy, categoria=CategoriaCilindro.objects.get(slug="11KG")
        )
        services.agregar_salida_camion(
            conteo_id=conteo_5.pk, camion_id=camion_a.pk, cantidad=4, usuario=bodeguero
        )
        services.agregar_salida_camion(
            conteo_id=conteo_11.pk, camion_id=camion_a.pk, cantidad=2, usuario=bodeguero
        )
        services.agregar_salida_camion(
            conteo_id=conteo_11.pk, camion_id=camion_b.pk, cantidad=3, usuario=bodeguero
        )

        client = _cliente(bodeguero.email)
        response = client.get(f"/api/inventario/salidas/resumen/?fecha={hoy.isoformat()}")
        assert response.status_code == 200
        datos = response.data
        camiones = {c["patente"]: c for c in datos["camiones"]}
        assert camiones["RESU101"]["total"] == 6
        assert camiones["RESU101"]["categorias"] == {"5KG": 4, "11KG": 2}
        assert camiones["RESU202"]["total"] == 3
        assert datos["total_general"] == 9

    def test_agregar_salidas_de_camion_actualiza_el_conteo(self, bodeguero, administrador):
        services.obtener_categorias()
        camion = Camion.objects.create(patente="TEST99")
        conteo = ConteoBodega.objects.create(
            fecha=timezone.localdate(),
            categoria=CategoriaCilindro.objects.get(slug="5KG"),
            en_bodega=10,
        )
        client = _cliente(bodeguero.email)
        response = client.post(
            f"/api/inventario/conteos/{conteo.pk}/salidas/",
            {"camion": camion.pk, "cantidad": 3, "hora": "08:30:00"},
            format="json",
        )
        assert response.status_code == 201
        assert response.data["camion_patente"] == "TEST99"
        conteo.refresh_from_db()
        assert conteo.salidas_manana == 3
        assert conteo.total == 13
        assert AuditoriaLog.objects.filter(accion="AGREGAR_SALIDA_CAMION").exists()

        admin_client = _cliente(administrador.email, "Admin12345!")
        borrado = admin_client.delete(f"/api/inventario/salidas/{response.data['id']}/")
        assert borrado.status_code == 200
        conteo.refresh_from_db()
        assert conteo.salidas_manana == 0
