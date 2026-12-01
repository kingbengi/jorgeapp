import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from flota.models import Camion
from gamificacion.models import EventoGamificacion, Misión
from users.models import Rol, User, UserRol, WorkerProfile


def _imagen(nombre="camion.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (12, 12), color="red").save(buffer, format="PNG")
    return SimpleUploadedFile(nombre, buffer.getvalue(), content_type="image/png")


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
    return _usuario("bodeguero-flota@jorgegas.cl")


@pytest.fixture
def administrador():
    return _usuario("admin-flota@jorgegas.cl", admin=True, password="Admin12345!")


@pytest.fixture
def gustavo():
    usuario = _usuario("gustavo.bodega@jorgegas.cl")
    usuario.username = "gustavo.bodega"
    usuario.save(update_fields=["username"])
    return usuario


@pytest.mark.django_db
class TestFlotaAPI:
    def test_operario_puede_listar_la_flota_inicial(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.get("/api/flota/camiones/")
        assert response.status_code == 200
        patentes = {fila["patente"] for fila in response.data}
        assert "WBFG59" in patentes
        assert "PBKB32" in patentes
        assert len(patentes) >= 19

    def test_flota_inicial_conserva_estados_y_motivos(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.get("/api/flota/camiones/")
        por_patente = {fila["patente"]: fila for fila in response.data}
        assert por_patente["WBFG59"]["estado"] == "OPERATIVO"
        assert por_patente["KPXS30"]["estado"] == "PANA"
        assert por_patente["KPXS30"]["motivo"] == "PANA TEMPERATURA"

    def test_operario_no_puede_crear_camion(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.post(
            "/api/flota/camiones/",
            {"patente": "ZZZZ99", "estado": "OPERATIVO"},
            format="json",
        )
        assert response.status_code == 403
        assert not Camion.objects.filter(patente="ZZZZ99").exists()

    def test_admin_crea_camion_y_queda_en_auditoria(self, administrador):
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            "/api/flota/camiones/",
            {"patente": "zzzz99", "estado": "OPERATIVO"},
            format="json",
        )
        assert response.status_code == 201
        assert response.data["patente"] == "ZZZZ99"
        assert AuditoriaLog.objects.filter(accion="CREAR_CAMION", entidad="CAMION").exists()

    def test_pana_exige_motivo(self, administrador):
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            "/api/flota/camiones/",
            {"patente": "ZZZZ98", "estado": "PANA"},
            format="json",
        )
        assert response.status_code == 400
        assert "motivo" in response.data

    def test_admin_edita_camion_y_limpiar_motivo_al_quedar_operativo(self, administrador):
        camion = Camion.objects.get(patente="KPXS30")
        client = _cliente(administrador.email, "Admin12345!")
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"estado": "OPERATIVO"},
            format="json",
        )
        assert response.status_code == 200
        camion.refresh_from_db()
        assert camion.estado == "OPERATIVO"
        assert camion.motivo == ""
        assert AuditoriaLog.objects.filter(accion="EDITAR_CAMION", entidad="CAMION").exists()

    def test_filtro_por_estado(self, bodeguero):
        client = _cliente(bodeguero.email)
        response = client.get("/api/flota/camiones/?estado=PANA")
        assert response.status_code == 200
        assert response.data
        assert all(fila["estado"] == "PANA" for fila in response.data)

    def test_admin_sube_foto_del_camion(self, administrador, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WBFG59")
        client = _cliente(administrador.email, "Admin12345!")
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"foto": _imagen()},
            format="multipart",
        )
        assert response.status_code == 200, response.data
        camion.refresh_from_db()
        assert camion.foto.name.startswith("flota/camiones/")
        assert response.data["foto_url"].endswith(camion.foto.url)
        assert camion.foto.storage.exists(camion.foto.name)
        assert AuditoriaLog.objects.filter(accion="EDITAR_CAMION", entidad="CAMION").exists()

    def test_gustavo_sube_foto_y_avanza_la_mision(self, gustavo, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WBFG59")
        mision = Misión.objects.get(clave="05-foto-camion")
        client = _cliente(gustavo.email)
        response = client.post(
            f"/api/flota/camiones/{camion.pk}/foto/",
            {"foto": _imagen("gustavo.png")},
            format="multipart",
        )
        assert response.status_code == 200, response.data
        camion.refresh_from_db()
        assert camion.foto.name.startswith("flota/camiones/")
        assert response.data["foto_url"].endswith(camion.foto.url)
        perfil = WorkerProfile.objects.get(user=gustavo)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert AuditoriaLog.objects.filter(
            accion="EDITAR_FOTO_CAMION", entidad="CAMION", entidad_id=camion.pk
        ).exists()

    def test_gustavo_no_puede_editar_otros_datos_del_camion(self, gustavo):
        camion = Camion.objects.get(patente="WBFS94")
        client = _cliente(gustavo.email)
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"patente": "ZZZZ96", "estado": "PANA", "motivo": "Inventado"},
            format="json",
        )
        assert response.status_code == 403
        camion.refresh_from_db()
        assert camion.patente == "WBFS94"
        assert camion.estado == "OPERATIVO"

    def test_gustavo_no_puede_crear_ni_eliminar_camiones(self, gustavo):
        client = _cliente(gustavo.email)
        alta = client.post(
            "/api/flota/camiones/",
            {"patente": "ZZZZ95", "estado": "OPERATIVO"},
            format="json",
        )
        assert alta.status_code == 403
        assert not Camion.objects.filter(patente="ZZZZ95").exists()

        camion = Camion.objects.get(patente="WDDD37")
        baja = client.delete(f"/api/flota/camiones/{camion.pk}/")
        assert baja.status_code == 403
        assert Camion.objects.filter(pk=camion.pk).exists()

    def test_gustavo_quita_foto_y_borra_el_archivo(self, gustavo, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="LZFX91")
        camion.foto = _imagen("gustavo-borrar.png")
        camion.save()
        nombre = camion.foto.name
        assert camion.foto.storage.exists(nombre)

        client = _cliente(gustavo.email)
        response = client.post(f"/api/flota/camiones/{camion.pk}/foto/eliminar/")
        assert response.status_code == 200, response.data
        assert response.data["foto_url"] is None
        camion.refresh_from_db()
        assert not camion.foto
        assert not camion.foto.storage.exists(nombre)
        assert AuditoriaLog.objects.filter(
            accion="ELIMINAR_FOTO_CAMION", entidad="CAMION", entidad_id=camion.pk
        ).exists()

    def test_subir_foto_del_camion_otorga_xp_y_pjg(self, administrador, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WBFG59")
        mision = Misión.objects.get(clave="05-foto-camion")
        client = _cliente(administrador.email, "Admin12345!")
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"foto": _imagen("recompensa.png")},
            format="multipart",
        )
        assert response.status_code == 200, response.data
        perfil = WorkerProfile.objects.get(user=administrador)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert EventoGamificacion.objects.filter(
            user=administrador,
            tipo=EventoGamificacion.Tipo.MISSION_COMPLETADA,
            origen_id=mision.pk,
        ).exists()

    def test_foto_aparece_en_el_listado(self, administrador, bodeguero, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WBFS94")
        camion.foto = _imagen("otro.png")
        camion.save()
        client = _cliente(bodeguero.email)
        response = client.get("/api/flota/camiones/?buscar=WBFS94")
        assert response.status_code == 200
        assert response.data[0]["foto_url"]

    def test_operario_no_puede_subir_foto(self, bodeguero, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WDDP41")
        client = _cliente(bodeguero.email)
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"foto": _imagen()},
            format="multipart",
        )
        assert response.status_code == 403
        camion.refresh_from_db()
        assert not camion.foto

    def test_operario_no_puede_usar_endpoint_de_foto(self, bodeguero, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="PFBP84")
        client = _cliente(bodeguero.email)
        response = client.post(
            f"/api/flota/camiones/{camion.pk}/foto/",
            {"foto": _imagen()},
            format="multipart",
        )
        assert response.status_code == 403
        camion.refresh_from_db()
        assert not camion.foto

    def test_admin_quita_foto_y_borra_el_archivo(self, administrador, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WDDD37")
        camion.foto = _imagen("borrar.png")
        camion.save()
        nombre = camion.foto.name
        assert camion.foto.storage.exists(nombre)

        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(f"/api/flota/camiones/{camion.pk}/foto/eliminar/")
        assert response.status_code == 200, response.data
        assert response.data["foto_url"] is None
        camion.refresh_from_db()
        assert not camion.foto
        assert not camion.foto.storage.exists(nombre)
        assert AuditoriaLog.objects.filter(accion="ELIMINAR_FOTO_CAMION", entidad="CAMION").exists()

    def test_rechaza_foto_mayor_a_5mb(self, administrador, settings, tmp_path):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="WDDC45")
        archivo = SimpleUploadedFile(
            "grande.png", b"x" * (5 * 1024 * 1024 + 1), content_type="image/png"
        )
        client = _cliente(administrador.email, "Admin12345!")
        response = client.patch(
            f"/api/flota/camiones/{camion.pk}/",
            {"foto": archivo},
            format="multipart",
        )
        assert response.status_code == 400
        assert "foto" in response.data

    def test_endpoint_de_foto_rechaza_archivo_mayor_a_5mb(
        self, administrador, settings, tmp_path
    ):
        settings.MEDIA_ROOT = tmp_path
        camion = Camion.objects.get(patente="PFBP94")
        archivo = SimpleUploadedFile(
            "grande.png", b"x" * (5 * 1024 * 1024 + 1), content_type="image/png"
        )
        client = _cliente(administrador.email, "Admin12345!")
        response = client.post(
            f"/api/flota/camiones/{camion.pk}/foto/",
            {"foto": archivo},
            format="multipart",
        )
        assert response.status_code == 400
        assert "foto" in response.data

    def test_admin_elimina_camion_y_queda_en_auditoria(self, administrador):
        camion = Camion.objects.create(patente="ZZZZ97")
        client = _cliente(administrador.email, "Admin12345!")
        response = client.delete(f"/api/flota/camiones/{camion.pk}/")
        assert response.status_code == 204
        assert not Camion.objects.filter(pk=camion.pk).exists()
        assert AuditoriaLog.objects.filter(accion="ELIMINAR_CAMION", entidad="CAMION").exists()
