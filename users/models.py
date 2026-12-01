from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

from users.choices import Cargo


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("El email es obligatorio.")
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Usuario del sistema con autenticación por email."""

    email = models.EmailField(unique=True)
    username = models.CharField(
        max_length=150,
        unique=True,
        null=True,
        blank=True,
        help_text="Identificador legado opcional (ej: gustavo.bodega). La autenticación es por email.",
    )
    nombre = models.CharField(max_length=120, blank=True)
    telefono = models.CharField(max_length=20, blank=True)
    fecha_nacimiento = models.DateField(
        null=True,
        blank=True,
        help_text="Fecha de nacimiento para el perfil de bienvenida.",
    )
    foto = models.ImageField(
        upload_to="avatars/",
        null=True,
        blank=True,
        help_text="Foto de perfil del usuario.",
    )
    debe_cambiar_password = models.BooleanField(
        default=False,
        help_text="Contraseña temporal pendiente de cambio obligatorio.",
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_superuser = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["nombre"]

    objects = UserManager()

    def __str__(self):
        return self.email


class Rol(models.Model):
    """Catálogo de roles del sistema."""

    nombre = models.CharField(max_length=50, unique=True)

    class Meta:
        ordering = ["nombre"]

    def __str__(self):
        return self.nombre


class UserRol(models.Model):
    """Asignación usuario -> rol."""

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="user_roles",
    )
    rol = models.ForeignKey(
        Rol,
        on_delete=models.CASCADE,
        related_name="usuarios",
    )

    class Meta:
        unique_together = ("user", "rol")


class WorkerProfile(models.Model):
    """Perfil operativo y de gamificación del trabajador."""

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="worker_profile",
    )
    nombre = models.CharField(max_length=120)
    # ``cargo`` se conserva como etiqueta legada; ``cargo_codigo`` es la fuente
    # de verdad de la jerarquía laboral (independiente de los roles técnicos).
    cargo = models.CharField(max_length=100, default="Bodeguero")
    cargo_codigo = models.CharField(
        max_length=40,
        choices=Cargo.choices,
        default=Cargo.BODEGUERO,
    )
    departamento = models.CharField(max_length=100, default="Bodega")
    nivel = models.PositiveIntegerField(default=1)
    xp = models.PositiveIntegerField(default=0)
    monedas_gas_coin = models.PositiveIntegerField(default=0)
    fecha_creacion = models.DateTimeField(auto_now_add=True)
    fecha_actualizacion = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-fecha_creacion"]

    def __str__(self):
        return f"{self.nombre} (Nivel {self.nivel})"

    def cargo_efectivo(self):
        """Cargo laboral normalizado, incluyendo valores legados en ``cargo``."""
        return Cargo.normalizar(self.cargo_codigo) or Cargo.normalizar(self.cargo)


class HistorialCargo(models.Model):
    """Registro de ascensos/cambios de cargo autorizados por un administrador."""

    usuario = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="historial_cargos",
    )
    fecha = models.DateTimeField(auto_now_add=True)
    cargo_anterior = models.CharField(max_length=40, choices=Cargo.choices)
    cargo_nuevo = models.CharField(max_length=40, choices=Cargo.choices)
    administrador = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cargos_autorizados",
    )
    motivo = models.TextField()

    class Meta:
        ordering = ["-fecha"]

    def __str__(self):
        return f"{self.usuario}: {self.cargo_anterior} -> {self.cargo_nuevo}"


class PersonalAsistencia(models.Model):
    """Trabajadores que Gustavo administra para tomarles la asistencia.

    El alta se hace siempre desde una cuenta existente: este modelo sólo
    referencia al usuario, sin duplicar sus datos personales ni otorgarle
    permisos adicionales.
    """

    usuario = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="personal_asistencia",
    )
    activo = models.BooleanField(default=True)
    agregado_por = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="personal_asistencia_agregado",
    )
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["usuario__nombre", "usuario__email"]

    def __str__(self):
        return f"{self.usuario} ({'activo' if self.activo else 'inactivo'})"


class AsistenciaDiaria(models.Model):
    """Reporte diario de asistencia de un trabajador.

    Puede ser enviado por el propio trabajador o registrado por Gustavo desde
    la pestaña "Personal" de su perfil. En ambos casos existe un solo registro
    por usuario y fecha.
    """

    class Estado(models.TextChoices):
        PRESENTE = "PRESENTE", "Presente"
        AUSENTE = "AUSENTE", "Ausente"
        JUSTIFICADO = "JUSTIFICADO", "Justificado"
        TARDANZA = "TARDANZA", "Tardanza"
        LICENCIA = "LICENCIA", "Licencia"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="asistencias_diarias",
    )
    fecha = models.DateField(default=timezone.localdate)
    estado = models.CharField(
        max_length=20,
        choices=Estado.choices,
        default=Estado.PRESENTE,
    )
    observaciones = models.TextField(blank=True, default="")
    registrado_por = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="asistencias_registradas",
        help_text="Quién marcó la asistencia; vacío si la reportó el propio trabajador.",
    )
    registrado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-fecha", "-registrado_en"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "fecha"],
                name="asistencia_diaria_unica_por_usuario_fecha",
            )
        ]

    def __str__(self):
        return f"{self.user}: {self.estado} ({self.fecha})"
