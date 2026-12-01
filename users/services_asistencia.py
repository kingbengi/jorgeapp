"""Servicios de asistencia diaria y del personal administrado por Gustavo."""

from django.core.exceptions import ValidationError
from django.db import transaction

from auditoria.services import registrar_auditoria
from users.models import AsistenciaDiaria, PersonalAsistencia
from users.services import es_usuario_gustavo


@transaction.atomic
def registrar_asistencia_diaria(
    *, usuario, fecha, estado, observaciones="", registrado_por=None
):
    """Guarda el reporte del día y alimenta su misión de gamificación.

    Es idempotente por usuario y fecha: un reenvío actualiza el reporte en vez
    de duplicarlo, y el evento de gamificación tampoco se duplica.
    ``registrado_por`` se usa cuando Gustavo marca la asistencia de otro
    trabajador; el evento y la recompensa siguen perteneciendo al trabajador.
    """
    if registrado_por is not None and not es_usuario_gustavo(registrado_por):
        raise ValidationError("Sólo Gustavo puede registrar la asistencia de otro trabajador.")

    asistencia, creada = AsistenciaDiaria.objects.update_or_create(
        user=usuario,
        fecha=fecha,
        defaults={
            "estado": estado,
            "observaciones": observaciones or "",
            "registrado_por": registrado_por,
        },
    )
    registrar_auditoria(
        usuario=registrado_por or usuario,
        accion="REGISTRO_ASISTENCIA_DIARIA",
        entidad="ASISTENCIA_DIARIA",
        entidad_id=asistencia.pk,
        detalle={
            "fecha": str(fecha),
            "estado": estado,
            "operacion": "ALTA" if creada else "ACTUALIZACION",
            "usuario": usuario.pk,
            "registrado_por": registrado_por.pk if registrado_por else None,
        },
    )
    # Importación diferida para evitar un ciclo entre users y gamificacion.
    from gamificacion.services import registrar_evento_operativo

    registrar_evento_operativo(
        usuario,
        tipo="ASISTENCIA_DIARIA",
        origen_tipo="ASISTENCIA_DIARIA",
        origen_id=asistencia.pk,
        fecha=fecha,
        descripcion=f"Asistencia reportada: {estado}.",
    )
    return asistencia, creada


@transaction.atomic
def agregar_personal(*, usuario, agregado_por):
    """Da de alta a un usuario existente en el personal de Gustavo."""
    if not es_usuario_gustavo(agregado_por):
        raise ValidationError("Sólo Gustavo puede administrar el personal.")
    if es_usuario_gustavo(usuario):
        raise ValidationError("Gustavo no puede agregarse a su propio personal.")

    personal, creado = PersonalAsistencia.objects.get_or_create(
        usuario=usuario,
        defaults={"agregado_por": agregado_por, "activo": True},
    )
    if not creado and not personal.activo:
        personal.activo = True
        personal.agregado_por = agregado_por
        personal.save(update_fields=["activo", "agregado_por"])

    registrar_auditoria(
        usuario=agregado_por,
        accion="ALTA_PERSONAL_ASISTENCIA",
        entidad="PERSONAL_ASISTENCIA",
        entidad_id=personal.pk,
        detalle={"usuario": usuario.pk, "operacion": "ALTA" if creado else "REACTIVACION"},
    )
    return personal, creado


@transaction.atomic
def dar_de_baja_personal(*, personal, registrado_por):
    """Quita a un trabajador del personal sin borrar su historial de asistencia."""
    if not es_usuario_gustavo(registrado_por):
        raise ValidationError("Sólo Gustavo puede administrar el personal.")

    personal.activo = False
    personal.save(update_fields=["activo"])
    registrar_auditoria(
        usuario=registrado_por,
        accion="BAJA_PERSONAL_ASISTENCIA",
        entidad="PERSONAL_ASISTENCIA",
        entidad_id=personal.pk,
        detalle={"usuario": personal.usuario_id, "operacion": "BAJA"},
    )
    return personal
