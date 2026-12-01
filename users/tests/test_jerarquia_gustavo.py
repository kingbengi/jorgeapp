import io
import os
from unittest import mock

import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from gamificacion.models import EventoGamificacion
from gamificacion.services import otorgar_xp
from inventario import services as servicios_inventario
from inventario.models import MovimientoInventario, SolicitudAjuste
from users.choices import Cargo
from users.models import HistorialCargo, Rol, User, UserRol, WorkerProfile
from users.services import (
    GUSTAVO_EMAIL,
    GUSTAVO_USERNAME,
    asegurar_usuario_gustavo,
    obtener_roles_usuario,
)
from users.services_cargos import asignar_rol, indicadores_elegibilidad, promover_cargo, revocar_rol

TEMPORAL = "Gustavo#Temporal2026!"
DEFINITIVA = "Gustavo#Definitiva2026!"


def _cliente(usuario, password):
    client = APIClient()
    respuesta = client.post(
        "/api/auth/token/", {"email": usuario.email, "password": password}, format="json"
    )
    assert respuesta.status_code == 200, respuesta.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {respuesta.data['access']}")
    return client


def _administrador():
    administrador = User.objects.create_user(
        email="admin-jerarquia@jorgegas.cl",
        password="Admin#Jerarquia2026!",
        nombre="Administrador",
        is_staff=True,
        is_superuser=True,
    )
    rol, _ = Rol.objects.get_or_create(nombre="ADMINISTRADOR")
    UserRol.objects.create(user=administrador, rol=rol)
    return administrador


def _gustavo(cambiar_password=True):
    usuario, _ = asegurar_usuario_gustavo(TEMPORAL)
    if cambiar_password:
        usuario.debe_cambiar_password = False
        usuario.save(update_fields=["debe_cambiar_password"])
    return usuario


def _bodeguero():
    usuario = User.objects.create_user(
        email="operario@jorgegas.cl", password="Operario#2026!", nombre="Operario"
    )
    rol, _ = Rol.objects.get_or_create(nombre="BODEGUERO")
    UserRol.objects.create(user=usuario, rol=rol)
    WorkerProfile.objects.create(user=usuario, nombre="Operario", cargo_codigo=Cargo.BODEGUERO)
    return usuario


def _movimiento(usuario, cantidad=1):
    return servicios_inventario.registrar_movimiento(
        fecha=timezone.localdate(),
        tipo=servicios_inventario.TIPO_COMPRA,
        categoria="5KG",
        cantidad=cantidad,
        usuario=usuario,
    )


@pytest.mark.django_db
def test_creacion_gustavo_es_idempotente_y_segura():
    usuario, creado = asegurar_usuario_gustavo(TEMPORAL)
    repetido, creado_de_nuevo = asegurar_usuario_gustavo(TEMPORAL)

    assert creado is True
    assert creado_de_nuevo is False
    assert repetido.pk == usuario.pk
    assert User.objects.filter(email__iexact=GUSTAVO_EMAIL).count() == 1
    assert User.objects.filter(username__iexact=GUSTAVO_USERNAME).count() == 1

    assert usuario.is_active is True
    assert usuario.is_staff is False
    assert usuario.is_superuser is False
    assert usuario.debe_cambiar_password is True
    assert usuario.check_password(TEMPORAL)
    assert TEMPORAL not in usuario.password

    perfil = usuario.worker_profile
    assert perfil.nombre == "Gustavo"
    assert perfil.departamento == "Bodega"
    assert perfil.cargo == "Subencargado de Bodega"
    assert perfil.cargo_codigo == Cargo.SUBENCARGADO_BODEGA
    assert perfil.cargo_efectivo() == Cargo.SUBENCARGADO_BODEGA
    assert obtener_roles_usuario(usuario) == ["BODEGUERO"]

    log = AuditoriaLog.objects.get(accion="CREAR_USUARIO", entidad_id=usuario.pk)
    assert TEMPORAL not in str(log.detalle)


@pytest.mark.django_db
def test_comando_crea_usuario_sin_imprimir_ni_registrar_la_contrasena():
    salida = io.StringIO()
    with mock.patch.dict(os.environ, {"JORGEGAS_GUSTAVO_PASSWORD": TEMPORAL}):
        call_command("crear_usuario_gustavo", "--password-desde-entorno", stdout=salida)
        call_command("crear_usuario_gustavo", "--password-desde-entorno", stdout=salida)

    assert "creado" in salida.getvalue()
    assert TEMPORAL not in salida.getvalue()
    assert User.objects.filter(email=GUSTAVO_EMAIL).count() == 1
    assert all(TEMPORAL not in str(log.detalle) for log in AuditoriaLog.objects.all())


@pytest.mark.django_db
def test_gustavo_no_puede_operar_hasta_cambiar_contrasena():
    usuario = _gustavo(cambiar_password=False)
    client = _cliente(usuario, TEMPORAL)

    me = client.get("/api/auth/me/")
    assert me.status_code == 200
    assert me.data["debe_cambiar_password"] is True

    for url in (
        "/api/inventario/movimientos/",
        "/api/inventario/inventario/",
        "/api/capacitaciones/cursos/",
        "/api/users/",
    ):
        assert client.get(url).status_code == 403

    respuesta = client.post(
        "/api/auth/password/",
        {"password_actual": TEMPORAL, "password_nueva": DEFINITIVA},
        format="json",
    )
    assert respuesta.status_code == 200

    usuario.refresh_from_db()
    assert usuario.debe_cambiar_password is False
    assert usuario.check_password(DEFINITIVA)

    token = APIClient().post(
        "/api/auth/token/", {"email": GUSTAVO_EMAIL, "password": DEFINITIVA}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    assert client.get("/api/inventario/movimientos/").status_code == 200


@pytest.mark.django_db
def test_gustavo_registra_y_consulta_operaciones():
    gustavo = _gustavo()
    client = _cliente(gustavo, TEMPORAL)

    respuesta = client.post(
        "/api/inventario/movimientos/",
        {"tipo": "COMPRA", "categoria": "5KG", "cantidad": 2},
        format="json",
    )
    assert respuesta.status_code == 201
    assert MovimientoInventario.objects.get(pk=respuesta.data["id"]).usuario_id == gustavo.pk

    listado = client.get("/api/inventario/movimientos/")
    assert listado.status_code == 200
    assert any(m["id"] == respuesta.data["id"] for m in listado.data)


@pytest.mark.django_db
def test_gustavo_valida_movimientos_ajenos_pero_no_propios():
    gustavo = _gustavo()
    bodeguero = _bodeguero()
    client = _cliente(gustavo, TEMPORAL)

    ajeno = _movimiento(bodeguero)
    propio = _movimiento(gustavo)

    respuesta = client.post(
        f"/api/inventario/movimientos/{ajeno.pk}/validar/", {}, format="json"
    )
    assert respuesta.status_code == 200
    ajeno.refresh_from_db()
    assert ajeno.validado is True

    otro_ajeno = _movimiento(bodeguero, cantidad=2)
    respuesta = client.post(
        f"/api/gamificacion/movimientos/{otro_ajeno.pk}/validar/", {}, format="json"
    )
    assert respuesta.status_code == 200

    for url in (
        f"/api/inventario/movimientos/{propio.pk}/validar/",
        f"/api/gamificacion/movimientos/{propio.pk}/validar/",
    ):
        rechazo = client.post(url, {}, format="json")
        assert rechazo.status_code == 403
    propio.refresh_from_db()
    assert propio.validado is False
    assert not EventoGamificacion.objects.filter(
        user=gustavo,
        tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
        origen_tipo="MOVIMIENTO",
        origen_id=propio.pk,
    ).exists()


@pytest.mark.django_db
def test_gustavo_no_edita_historico_ni_administra_usuarios():
    gustavo = _gustavo()
    client = _cliente(gustavo, TEMPORAL)
    movimiento = _movimiento(_bodeguero())

    assert client.post(
        f"/api/inventario/movimientos/{movimiento.pk}/editar/",
        {"cantidad": 99},
        format="json",
    ).status_code == 403
    assert client.post(
        f"/api/inventario/movimientos/{movimiento.pk}/eliminar/", {}, format="json"
    ).status_code == 403
    assert client.post(
        "/api/inventario/jornadas/cerrar/", {"fecha": timezone.localdate().isoformat()},
        format="json",
    ).status_code == 403
    for url in (
        "/api/users/",
        "/api/users/perfiles/",
        "/api/auditoria/logs/",
        "/api/users/roles/",
        "/api/users/cargos/promover/",
        "/api/capacitaciones/lecciones/",
    ):
        assert client.get(url).status_code in (403, 405)
        if url in ("/api/users/roles/", "/api/users/cargos/promover/"):
            assert client.post(url, {}, format="json").status_code == 403
    assert client.get("/admin/").status_code == 302

    movimiento.refresh_from_db()
    assert movimiento.cantidad == 1


@pytest.mark.django_db
def test_gustavo_solicita_ajuste_sin_modificar_el_movimiento():
    gustavo = _gustavo()
    administrador = _administrador()
    movimiento = _movimiento(_bodeguero(), cantidad=3)
    cliente_gustavo = _cliente(gustavo, TEMPORAL)
    cliente_admin = _cliente(administrador, "Admin#Jerarquia2026!")

    respuesta = cliente_gustavo.post(
        f"/api/inventario/movimientos/{movimiento.pk}/solicitar-ajuste/",
        {"cambios": {"cantidad": 5}, "motivo": "Conteo físico distinto"},
        format="json",
    )
    assert respuesta.status_code == 201
    solicitud = SolicitudAjuste.objects.get(pk=respuesta.data["id"])
    assert solicitud.estado == SolicitudAjuste.Estado.PENDIENTE
    assert solicitud.solicitante_id == gustavo.pk

    movimiento.refresh_from_db()
    assert movimiento.cantidad == 3
    assert AuditoriaLog.objects.filter(
        accion="SOLICITAR_AJUSTE", entidad_id=movimiento.pk
    ).exists()

    assert any(
        item["id"] == solicitud.pk
        for item in cliente_gustavo.get("/api/inventario/ajustes/").data
    )
    assert any(
        item["id"] == solicitud.pk
        for item in cliente_admin.get("/api/inventario/ajustes/").data
    )
    assert cliente_gustavo.post(
        f"/api/inventario/ajustes/{solicitud.pk}/resolver/",
        {"aceptada": True},
        format="json",
    ).status_code == 403
    assert cliente_admin.post(
        f"/api/inventario/ajustes/{solicitud.pk}/resolver/",
        {"aceptada": True, "observaciones": "Aplicado por el administrador"},
        format="json",
    ).status_code == 200
    solicitud.refresh_from_db()
    assert solicitud.estado == SolicitudAjuste.Estado.RESUELTA


@pytest.mark.django_db
def test_indicadores_y_ascenso_no_otorgan_permisos_automaticamente():
    usuario = _bodeguero()
    administrador = _administrador()
    cliente_admin = _cliente(administrador, "Admin#Jerarquia2026!")

    movimiento = _movimiento(usuario)
    cliente_usuario = _cliente(usuario, "Operario#2026!")
    assert cliente_usuario.post(
        f"/api/gamificacion/movimientos/{movimiento.pk}/validar/", {}, format="json"
    ).status_code == 200
    otorgar_xp(usuario, 10, origen_tipo="TEST", origen_id=1, monedas=2)
    usuario = User.objects.get(pk=usuario.pk)

    indicadores = indicadores_elegibilidad(usuario)
    assert {"xp", "pjg", "capacitaciones_completadas", "desempeño"} <= set(indicadores)
    assert indicadores["xp"] >= 10
    assert indicadores["pjg"] >= 2
    assert indicadores["movimientos_validados"] == 1
    assert "elegible" in indicadores

    respuesta = cliente_admin.get(f"/api/users/elegibilidad/?usuario={usuario.pk}")
    assert respuesta.status_code == 200
    assert respuesta.data["usuario_id"] == usuario.pk

    roles_antes = obtener_roles_usuario(usuario)
    registro = promover_cargo(
        usuario=usuario,
        cargo_nuevo=Cargo.SUBENCARGADO_BODEGA,
        administrador=administrador,
        motivo="Ascenso por desempeño y capacitación",
    )
    assert registro.cargo_anterior == Cargo.BODEGUERO
    assert registro.cargo_nuevo == Cargo.SUBENCARGADO_BODEGA
    assert registro.administrador_id == administrador.pk
    assert "desempeño" in registro.motivo
    assert HistorialCargo.objects.filter(usuario=usuario).count() == 1
    assert AuditoriaLog.objects.filter(accion="CAMBIO_CARGO", entidad_id=usuario.pk).exists()
    usuario.refresh_from_db()
    assert usuario.worker_profile.cargo_codigo == Cargo.SUBENCARGADO_BODEGA
    assert obtener_roles_usuario(usuario) == roles_antes

    # El ascenso por sí solo no permite revisar el histórico ni administrar usuarios.
    cliente_usuario = _cliente(usuario, "Operario#2026!")
    assert cliente_usuario.get("/api/users/").status_code == 403


@pytest.mark.django_db
def test_cambios_de_roles_quedan_en_auditoria():
    administrador = _administrador()
    usuario = User.objects.create_user(
        email="sin-rol@jorgegas.cl", password="SinRol#2026!", nombre="Sin Rol"
    )
    cliente_admin = _cliente(administrador, "Admin#Jerarquia2026!")

    respuesta = cliente_admin.post(
        "/api/users/roles/", {"usuario": usuario.pk, "rol": "BODEGUERO"}, format="json"
    )
    assert respuesta.status_code == 200
    assert AuditoriaLog.objects.filter(
        accion="CAMBIO_PERMISO", entidad_id=usuario.pk, detalle__operacion="ASIGNAR"
    ).exists()

    assert revocar_rol(usuario, "BODEGUERO", administrador) is True
    assert AuditoriaLog.objects.filter(
        accion="CAMBIO_PERMISO", entidad_id=usuario.pk, detalle__operacion="REVOCAR"
    ).exists()
    assert asignar_rol(usuario, "BODEGUERO", administrador)[1] is True
