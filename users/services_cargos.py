"""Servicios de jerarquía laboral, elegibilidad y cambios de permisos."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from auditoria.services import registrar_auditoria
from users.choices import Cargo
from users.models import HistorialCargo, Rol, UserRol, WorkerProfile
from users.services import es_administrador, obtener_cargo_usuario

UMBRALES_POR_DEFECTO = {
    "xp": 50,
    "pjg": 10,
    "capacitaciones_completadas": 1,
    "desempeño": 70,
}


def _umbrales():
    configurados = getattr(settings, "JORGEGAS_UMBRALES_PROMOCION", None) or {}
    return {**UMBRALES_POR_DEFECTO, **configurados}


def indicadores_elegibilidad(user):
    """Indicadores de lectura para un ascenso.

    Esta función es informativa: no modifica cargos, roles ni permisos.
    """
    # Importaciones diferidas para evitar ciclos entre apps.
    from capacitaciones.models import Certificado
    from gamificacion.models import EventoGamificacion
    from inventario.models import MovimientoInventario

    perfil = getattr(user, "worker_profile", None)
    xp = int(getattr(perfil, "xp", 0) or 0)
    pjg = int(getattr(perfil, "monedas_gas_coin", 0) or 0)
    nivel = int(getattr(perfil, "nivel", 1) or 1)
    capacitaciones = Certificado.objects.filter(user=user, anulado=False).count()
    registrados = MovimientoInventario.objects.filter(usuario=user).count()
    validados = EventoGamificacion.objects.filter(
        user=user, tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO
    ).count()
    desempeno = round(validados * 100 / registrados) if registrados else 0

    umbrales = _umbrales()
    valores = {
        "xp": xp,
        "pjg": pjg,
        "capacitaciones_completadas": capacitaciones,
        "desempeño": desempeno,
    }
    faltantes = [clave for clave, minimo in umbrales.items() if valores[clave] < minimo]
    return {
        "usuario_id": user.pk,
        "cargo_actual": obtener_cargo_usuario(user),
        "nivel": nivel,
        **valores,
        "movimientos_registrados": registrados,
        "movimientos_validados": validados,
        "umbrales": umbrales,
        "elegible": not faltantes,
        "indicadores_faltantes": faltantes,
        "evaluado_en": timezone.now(),
    }


@transaction.atomic
def promover_cargo(usuario, cargo_nuevo, administrador, motivo):
    """Registra un cambio de cargo autorizado por un administrador.

    Solo actualiza el cargo laboral y su historial: **no** asigna roles ni
    permisos técnicos automáticamente.
    """
    if not administrador or not es_administrador(administrador):
        raise ValidationError(
            {"administrador": "Solo un administrador puede autorizar cambios de cargo."}
        )
    if str(cargo_nuevo) not in Cargo.values:
        raise ValidationError({"cargo_nuevo": "Cargo no válido."})
    motivo = str(motivo or "").strip()
    if not motivo:
        raise ValidationError({"motivo": "El motivo del cambio es obligatorio."})

    perfil, _ = WorkerProfile.objects.get_or_create(
        user=usuario,
        defaults={"nombre": usuario.nombre or usuario.email},
    )
    anterior = perfil.cargo_efectivo() or Cargo.BODEGUERO
    if anterior == cargo_nuevo:
        raise ValidationError({"cargo_nuevo": "El usuario ya posee ese cargo."})

    registro = HistorialCargo.objects.create(
        usuario=usuario,
        cargo_anterior=anterior,
        cargo_nuevo=cargo_nuevo,
        administrador=administrador,
        motivo=motivo,
    )
    perfil.cargo_codigo = cargo_nuevo
    perfil.cargo = Cargo(cargo_nuevo).label
    perfil.save(update_fields=["cargo", "cargo_codigo", "fecha_actualizacion"])

    registrar_auditoria(
        usuario=administrador,
        accion="CAMBIO_CARGO",
        entidad="USUARIO",
        entidad_id=usuario.pk,
        detalle={
            "cargo_anterior": anterior,
            "cargo_nuevo": cargo_nuevo,
            "motivo": motivo,
            "administrador_id": administrador.pk,
            "historial_id": registro.pk,
        },
    )
    return registro


@transaction.atomic
def asignar_rol(usuario, rol_nombre, administrador=None):
    """Asigna un rol técnico y deja constancia en auditoría."""
    nombre = str(rol_nombre or "").strip().upper()
    if not nombre:
        raise ValidationError({"rol": "El rol es obligatorio."})
    rol, _ = Rol.objects.get_or_create(nombre=nombre)
    asignacion, creada = UserRol.objects.get_or_create(user=usuario, rol=rol)
    if creada:
        registrar_auditoria(
            usuario=administrador,
            accion="CAMBIO_PERMISO",
            entidad="USUARIO",
            entidad_id=usuario.pk,
            detalle={
                "rol": rol.nombre,
                "operacion": "ASIGNAR",
                "administrador_id": administrador.pk if administrador else None,
            },
        )
    return asignacion, creada


@transaction.atomic
def revocar_rol(usuario, rol_nombre, administrador=None):
    """Revoca un rol técnico y deja constancia en auditoría."""
    nombre = str(rol_nombre or "").strip().upper()
    asignaciones = UserRol.objects.filter(user=usuario, rol__nombre=nombre)
    if not asignaciones.exists():
        return False
    asignaciones.delete()
    registrar_auditoria(
        usuario=administrador,
        accion="CAMBIO_PERMISO",
        entidad="USUARIO",
        entidad_id=usuario.pk,
        detalle={
            "rol": nombre,
            "operacion": "REVOCAR",
            "administrador_id": administrador.pk if administrador else None,
        },
    )
    return True
