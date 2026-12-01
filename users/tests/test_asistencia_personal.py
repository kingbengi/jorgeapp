from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from users.models import AsistenciaDiaria, PersonalAsistencia, User, WorkerProfile
from users.services import asegurar_usuario_gustavo

PASSWORD = "Personal#Asistencia2026!"


def _cliente(usuario, password=PASSWORD):
    client = APIClient()
    respuesta = client.post(
        "/api/auth/token/", {"email": usuario.email, "password": password}, format="json"
    )
    assert respuesta.status_code == 200, respuesta.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {respuesta.data['access']}")
    return client


def _gustavo(password_cambiada=True):
    usuario, _ = asegurar_usuario_gustavo(PASSWORD)
    if password_cambiada:
        usuario.debe_cambiar_password = False
        usuario.save(update_fields=["debe_cambiar_password"])
    return usuario


def _trabajador(email, nombre):
    usuario = User.objects.create_user(email=email, password=PASSWORD, nombre=nombre)
    WorkerProfile.objects.create(user=usuario, nombre=nombre)
    return usuario


@pytest.mark.django_db
def test_gustavo_administra_personal_y_toma_asistencia():
    gustavo = _gustavo()
    operario = _trabajador("personal-1@jorgegas.cl", "Ana")
    client = _cliente(gustavo)

    # /auth/me/ expone el indicador que muestra la pestaña sólo a Gustavo.
    assert client.get("/api/auth/me/").data["es_gustavo"] is True

    usuarios = client.get("/api/users/asistencia/usuarios/")
    assert usuarios.status_code == status.HTTP_200_OK
    ids = [item["id"] for item in usuarios.data]
    assert operario.pk in ids
    assert gustavo.pk not in ids

    alta = client.post("/api/users/asistencia/personal/", {"usuario": operario.pk}, format="json")
    assert alta.status_code == status.HTTP_201_CREATED, alta.data
    assert PersonalAsistencia.objects.filter(usuario=operario, activo=True).exists()

    hoy = timezone.localdate()
    dia = client.get(f"/api/users/asistencia/personal/dia/?fecha={hoy.isoformat()}")
    assert dia.status_code == status.HTTP_200_OK
    assert dia.data["fecha"] == hoy.isoformat()
    assert dia.data["resumen"]["SIN_REGISTRO"] == 1
    assert dia.data["personal"][0]["usuario"]["nombre"] == "Ana"

    marca = client.post(
        "/api/users/asistencia/personal/dia/",
        {
            "usuario": operario.pk,
            "fecha": hoy.isoformat(),
            "estado": "TARDANZA",
            "observaciones": "Llegó 10 min tarde",
        },
        format="json",
    )
    assert marca.status_code == status.HTTP_201_CREATED, marca.data
    assert marca.data["estado_display"] == "Tardanza"

    asistencia = AsistenciaDiaria.objects.get(user=operario, fecha=hoy)
    assert asistencia.estado == "TARDANZA"
    assert asistencia.registrado_por == gustavo
    assert AuditoriaLog.objects.filter(
        accion="REGISTRO_ASISTENCIA_DIARIA", detalle__registrado_por=gustavo.pk
    ).exists()

    # Un reenvío del mismo día actualiza el registro, nunca lo duplica.
    actualiza = client.post(
        "/api/users/asistencia/personal/dia/",
        {"usuario": operario.pk, "fecha": hoy.isoformat(), "estado": "LICENCIA"},
        format="json",
    )
    assert actualiza.status_code == status.HTTP_200_OK
    assert AsistenciaDiaria.objects.filter(user=operario, fecha=hoy).count() == 1

    dia = client.get(f"/api/users/asistencia/personal/dia/?fecha={hoy.isoformat()}")
    assert dia.data["resumen"]["LICENCIA"] == 1
    assert dia.data["personal"][0]["asistencia"]["estado"] == "LICENCIA"

    historial = client.get("/api/users/asistencia/personal/historial/")
    assert historial.status_code == status.HTTP_200_OK
    assert any(item["usuario"]["id"] == operario.pk for item in historial.data)


@pytest.mark.django_db
def test_baja_del_personal_conserva_el_historial():
    gustavo = _gustavo()
    operario = _trabajador("personal-2@jorgegas.cl", "Beto")
    personal = PersonalAsistencia.objects.create(usuario=operario, agregado_por=gustavo)
    fecha = timezone.localdate() - timedelta(days=1)
    AsistenciaDiaria.objects.create(user=operario, fecha=fecha, estado="PRESENTE")
    client = _cliente(gustavo)

    respuesta = client.delete(f"/api/users/asistencia/personal/{personal.pk}/")
    assert respuesta.status_code == status.HTTP_204_NO_CONTENT

    personal.refresh_from_db()
    assert personal.activo is False
    assert AsistenciaDiaria.objects.filter(user=operario, fecha=fecha).exists()
    dia = client.get(f"/api/users/asistencia/personal/dia/?fecha={fecha.isoformat()}")
    assert dia.data["personal"] == []


@pytest.mark.django_db
def test_otros_usuarios_no_pueden_usar_la_gestion_de_asistencia():
    _gustavo()
    operario = _trabajador("personal-3@jorgegas.cl", "Carla")
    client = _cliente(operario)

    assert client.get("/api/auth/me/").data["es_gustavo"] is False
    for ruta in (
        "/api/users/asistencia/usuarios/",
        "/api/users/asistencia/personal/",
        "/api/users/asistencia/personal/dia/",
        "/api/users/asistencia/personal/historial/",
    ):
        assert client.get(ruta).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_no_se_puede_agregar_a_gustavo_ni_marcar_a_quien_no_es_personal():
    gustavo = _gustavo()
    externo = _trabajador("personal-4@jorgegas.cl", "Daniela")
    client = _cliente(gustavo)

    respuesta = client.post(
        "/api/users/asistencia/personal/", {"usuario": gustavo.pk}, format="json"
    )
    assert respuesta.status_code == status.HTTP_400_BAD_REQUEST

    fecha = timezone.localdate()
    respuesta = client.post(
        "/api/users/asistencia/personal/dia/",
        {"usuario": externo.pk, "fecha": fecha.isoformat(), "estado": "PRESENTE"},
        format="json",
    )
    assert respuesta.status_code == status.HTTP_400_BAD_REQUEST
    assert not AsistenciaDiaria.objects.filter(user=externo, fecha=fecha).exists()


@pytest.mark.django_db
def test_contrasena_temporal_bloquea_la_gestion_de_asistencia():
    gustavo = _gustavo(password_cambiada=False)
    client = _cliente(gustavo)
    assert client.get("/api/users/asistencia/personal/dia/").status_code == status.HTTP_403_FORBIDDEN
