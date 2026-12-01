from django.db import models


class NivelConfig(models.Model):
    """Catálogo de niveles con su umbral mínimo de XP."""

    nivel = models.PositiveIntegerField(primary_key=True)
    titulo = models.CharField(max_length=50)
    xp_minimo = models.PositiveIntegerField()


class Misión(models.Model):
    """Misión diaria o semanal con métrica, objetivo y recompensas."""

    class Frecuencia(models.TextChoices):
        DIARIA = "DIARIA", "Diaria"
        SEMANAL = "SEMANAL", "Semanal"
        UNICA = "UNICA", "Única"

    class Metrica(models.TextChoices):
        REGISTROS = "REGISTROS", "Registros de movimientos"
        XP = "XP", "Experiencia ganada"
        INGRESOS = "INGRESOS", "Ingresos registrados"
        SALIDAS = "SALIDAS", "Salidas registradas"
        INVENTARIO_INICIAL = "INVENTARIO_INICIAL", "Inventario inicial registrado"
        CONTEO_BODEGA = "CONTEO_BODEGA", "Conteo de bodega"
        ASISTENCIA = "ASISTENCIA", "Reporte de asistencia diario"
        CAMIONES = "CAMIONES", "Recarga y descarga de camiones"
        FOTO_PERFIL = "FOTO_PERFIL", "Foto de perfil agregada"
        FOTO_CAMION = "FOTO_CAMION", "Foto de camión subida"

    clave = models.SlugField(unique=True)
    titulo = models.CharField(max_length=120)
    descripcion = models.TextField()
    frecuencia = models.CharField(max_length=20, choices=Frecuencia.choices, default=Frecuencia.DIARIA)
    metrica = models.CharField(max_length=20, choices=Metrica.choices, default=Metrica.REGISTROS)
    objetivo = models.PositiveIntegerField(default=1)
    recompensa_xp = models.PositiveIntegerField(default=10)
    recompensa_monedas = models.PositiveIntegerField(default=5)
    activa = models.BooleanField(default=True)
    usuario = models.ForeignKey(
        "users.User",
        on_delete=models.CASCADE,
        related_name="misiones_asignadas",
        null=True,
        blank=True,
        help_text="Si se indica, la misión es exclusiva de ese trabajador; vacío = misión global.",
    )

    class Meta:
        ordering = ["frecuencia", "clave"]


class Insignia(models.Model):
    """Badge con criterio de concesión (JSON simple)."""

    clave = models.SlugField(unique=True)
    titulo = models.CharField(max_length=120)
    descripcion = models.TextField()
    icono = models.CharField(max_length=50, default="medal")
    criterio = models.JSONField(default=dict)

    class Meta:
        ordering = ["titulo"]


class EventoGamificacion(models.Model):
    """Log inmutable de eventos que originan XP, misiones o insignias."""

    class Tipo(models.TextChoices):
        XP_OTORGADO = "XP_OTORGADO", "XP otorgado"
        MOVIMIENTO_REGISTRADO = "MOVIMIENTO_REGISTRADO", "Movimiento registrado"
        INVENTARIO_INICIAL = "INVENTARIO_INICIAL", "Inventario inicial registrado"
        CONTEO_BODEGA = "CONTEO_BODEGA", "Conteo de bodega registrado"
        ASISTENCIA_DIARIA = "ASISTENCIA_DIARIA", "Asistencia diaria reportada"
        CAMION_RECARGA = "CAMION_RECARGA", "Recarga de camión registrada"
        CAMION_DESCARGA = "CAMION_DESCARGA", "Descarga de camión registrada"
        FOTO_PERFIL = "FOTO_PERFIL", "Foto de perfil agregada"
        FOTO_CAMION = "FOTO_CAMION", "Foto de camión subida"
        MISSION_COMPLETADA = "MISSION_COMPLETADA", "Misión completada"
        BADGE_OTORGADO = "BADGE_OTORGADO", "Insignia otorgada"

    user = models.ForeignKey(
        "users.User",
        on_delete=models.CASCADE,
        related_name="eventos_gamificacion",
    )
    tipo = models.CharField(max_length=30, choices=Tipo.choices)
    puntos = models.PositiveIntegerField(default=0)
    descripcion = models.TextField(blank=True)
    origen_tipo = models.CharField(max_length=50, blank=True, default="")
    origen_id = models.PositiveIntegerField(blank=True, default=0)
    periodo = models.CharField(max_length=20, blank=True, default="")
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-fecha"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "tipo", "origen_tipo", "origen_id", "periodo"],
                name="evento_gamificacion_unico_por_origen",
            )
        ]


class UsuarioInsignia(models.Model):
    """Concesión de una insignia a un trabajador."""

    user = models.ForeignKey(
        "users.User",
        on_delete=models.CASCADE,
        related_name="insignias_conseguidas",
    )
    insignia = models.ForeignKey(
        Insignia,
        on_delete=models.CASCADE,
        related_name="concesiones",
    )
    fecha_concesion = models.DateTimeField(auto_now_add=True)
    motivo = models.CharField(max_length=255, default="")

    class Meta:
        unique_together = ("user", "insignia")
        ordering = ["-fecha_concesion"]
