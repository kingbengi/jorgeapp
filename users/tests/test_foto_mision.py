import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from gamificacion.models import EventoGamificacion, Misión
from users.models import User, WorkerProfile


def _imagen(nombre="perfil.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (12, 12), color="blue").save(buffer, format="PNG")
    return SimpleUploadedFile(nombre, buffer.getvalue(), content_type="image/png")


@pytest.mark.django_db
def test_subir_foto_de_perfil_otorga_xp_y_pjg(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    usuario = User.objects.create_user(
        email="foto-mision@jorgegas.cl", password="Password12345!", nombre="Jorge"
    )
    mision = Misión.objects.get(clave="04-foto-perfil")
    client = APIClient()
    token = client.post(
        "/api/auth/token/",
        {"email": usuario.email, "password": "Password12345!"},
        format="json",
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    respuesta = client.post(
        "/api/users/me/",
        {"foto": _imagen(), "nombre": "Jorge"},
        format="multipart",
    )
    assert respuesta.status_code == 200, respuesta.data

    perfil = WorkerProfile.objects.get(user=usuario)
    assert int(perfil.xp) == int(mision.recompensa_xp)
    assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
    assert EventoGamificacion.objects.filter(
        user=usuario,
        tipo=EventoGamificacion.Tipo.MISSION_COMPLETADA,
        origen_id=mision.pk,
        periodo="2000-01-01",
    ).exists()
