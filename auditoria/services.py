from auditoria.models import AuditoriaLog


def registrar_auditoria(
    *,
    usuario=None,
    accion: str = "",
    entidad: str = "",
    entidad_id=None,
    detalle: dict = None,
    resultado: str = "EXITOSO",
) -> AuditoriaLog:
    """Registra un log de auditoría de acciones críticas."""
    return AuditoriaLog.objects.create(
        usuario=usuario,
        accion=accion,
        entidad=entidad,
        entidad_id=entidad_id,
        detalle=detalle or {},
        resultado=resultado,
    )
