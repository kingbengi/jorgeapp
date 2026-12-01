import io
import os
from unittest import mock

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from users.choices import Cargo
from users.models import User
from users.services import (
    VICTOR_EMAIL,
    VICTOR_USERNAME,
    asegurar_usuario_victor,
    obtener_roles_usuario,
)

TEMPORAL = "Taller#Mecanico2026!"
DEFINITIVA = "Taller#Definitiva2026!"


@pytest.mark.django_db
def test_creacion_victor_es_idempotente_y_segura():
    usuario, creado = asegurar_usuario_victor(TEMPORAL)
    repetido, creado_de_nuevo = asegurar_usuario_victor(TEMPORAL)

    assert creado is True
    assert creado_de_nuevo is False
    assert repetido.pk == usuario.pk
    assert User.objects.filter(email__iexact=VICTOR_EMAIL).count() == 1
    assert User.objects.filter(username__iexact=VICTOR_USERNAME).count() == 1

    assert usuario.is_active is True
    assert usuario.is_staff is False
    assert usuario.is_superuser is False
    assert usuario.debe_cambiar_password is True
    assert usuario.check_password(TEMPORAL)
    assert TEMPORAL not in usuario.password

    perfil = usuario.worker_profile
    assert perfil.nombre == "Víctor"
    assert perfil.departamento == "Taller"
    assert perfil.cargo == "Mecánico"
    assert perfil.cargo_codigo == Cargo.MECANICO
    assert perfil.cargo_efectivo() == Cargo.MECANICO
    assert obtener_roles_usuario(usuario) == ["BODEGUERO"]

    log = AuditoriaLog.objects.get(accion="CREAR_USUARIO", entidad_id=usuario.pk)
    assert TEMPORAL not in str(log.detalle)


@pytest.mark.django_db
def test_comando_crea_victor_sin_imprimir_ni_registrar_la_contrasena():
    salida = io.StringIO()
    with mock.patch.dict(os.environ, {"JORGEGAS_VICTOR_PASSWORD": TEMPORAL}):
        call_command("crear_usuario_victor", "--password-desde-entorno", stdout=salida)
        call_command("crear_usuario_victor", "--password-desde-entorno", stdout=salida)

    assert "creado" in salida.getvalue()
    assert TEMPORAL not in salida.getvalue()
    assert User.objects.filter(email=VICTOR_EMAIL).count() == 1
    assert all(TEMPORAL not in str(log.detalle) for log in AuditoriaLog.objects.all())


@pytest.mark.django_db
def test_victor_debe_cambiar_contrasena_antes_de_operar():
    usuario, _ = asegurar_usuario_victor(TEMPORAL)
    client = APIClient()
    respuesta = client.post(
        "/api/auth/token/", {"email": usuario.email, "password": TEMPORAL}, format="json"
    )
    assert respuesta.status_code == 200, respuesta.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {respuesta.data['access']}")

    me = client.get("/api/auth/me/")
    assert me.status_code == 200
    assert me.data["debe_cambiar_password"] is True
    assert client.get("/api/inventario/movimientos/").status_code == 403

    cambio = client.post(
        "/api/auth/password/",
        {"password_actual": TEMPORAL, "password_nueva": DEFINITIVA},
        format="json",
    )
    assert cambio.status_code == 200

    usuario.refresh_from_db()
    assert usuario.debe_cambiar_password is False
    assert usuario.check_password(DEFINITIVA)

    token = APIClient().post(
        "/api/auth/token/", {"email": VICTOR_EMAIL, "password": DEFINITIVA}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    assert client.get("/api/inventario/movimientos/").status_code == 200
