from django.db import models


class AuditoriaLog(models.Model):
    """Registro de auditoría de acciones críticas sobre entidades."""

    usuario = models.ForeignKey(
        "users.User",
        on_delete=models.SET_NULL,
        null=True,
        related_name="registros_auditoria",
    )
    accion = models.CharField(max_length=80)
    entidad = models.CharField(max_length=80, blank=True)
    entidad_id = models.PositiveIntegerField(null=True, blank=True)
    detalle = models.JSONField(default=dict, blank=True)
    resultado = models.CharField(max_length=20, default="EXITOSO")

    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-fecha"]
