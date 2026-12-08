from django.db import models


class Camion(models.Model):
    """Camión de la flota con su estado operativo y motivo de la falla."""

    class Estado(models.TextChoices):
        OPERATIVO = "OPERATIVO", "Operativo"
        PANA = "PANA", "Pana"
        MANTENIMIENTO = "MANTENIMIENTO", "Mantenimiento"
        FUERA_SERVICIO = "FUERA_SERVICIO", "Fuera de servicio"

    patente = models.CharField(
        max_length=10,
        unique=True,
        help_text="Patente del camión, ej: WBFG59.",
    )
    estado = models.CharField(
        max_length=20,
        choices=Estado.choices,
        default=Estado.OPERATIVO,
    )
    motivo = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Falla o detalle del estado cuando no está operativo.",
    )
    observaciones = models.TextField(blank=True, default="")
    foto = models.ImageField(
        upload_to="flota/camiones/",
        blank=True,
        null=True,
        help_text="Foto del camión (máximo 5 MB).",
    )
    latitud = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        help_text="Latitud de la ubicación actual del camión.",
    )
    longitud = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        help_text="Longitud de la ubicación actual del camión.",
    )
    ubicacion_confirmada = models.BooleanField(
        default=False,
        help_text="Indica si la ubicación actual fue confirmada en el mapa.",
    )
    activo = models.BooleanField(default=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["patente"]
        verbose_name = "Camión"
        verbose_name_plural = "Camiones"

    def save(self, *args, **kwargs):
        self.patente = (self.patente or "").strip().upper()
        if self.estado == self.Estado.OPERATIVO:
            self.motivo = ""
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.patente} · {self.get_estado_display()}"
