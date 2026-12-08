"""Crea un superusuario de producción de forma segura e idempotente.

Requisitos de seguridad:
- Solo se ejecuta si ``JORGEGAS_CREATE_SUPERUSER_ENABLED=true``.
- Lee el correo desde ``JORGEGAS_SUPERUSER_EMAIL``.
- Lee la contraseña desde ``JORGEGAS_SUPERUSER_PASSWORD``.
- Nunca imprime, registra, guarda en archivo ni incluye secretos en el repo.
- No modifica contraseñas de usuarios existentes.
- No modifica ni elimina ningún otro dato.
- No crea migraciones.

Uso en Render Free sin shell:
  1. Configurar las variables de entorno en Render (no en render.yaml).
  2. Habilitar ``JORGEGAS_CREATE_SUPERUSER_ENABLED=true`` en un despliegue controlado.
  3. ``start.sh`` ejecuta ``python manage.py crear_superusuario`` antes de gunicorn.
  4. Verificar acceso.
  5. ``JORGEGAS_CREATE_SUPERUSER_ENABLED=false``.
  6. Eliminar ``JORGEGAS_SUPERUSER_PASSWORD`` del entorno y redeploy.
"""

from __future__ import annotations

import os

from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction

ACTIVATION_ENV = "JORGEGAS_CREATE_SUPERUSER_ENABLED"
EMAIL_ENV = "JORGEGAS_SUPERUSER_EMAIL"
PASSWORD_ENV = "JORGEGAS_SUPERUSER_PASSWORD"
NAME_ENV = "JORGEGAS_SUPERUSER_NAME"

DEFAULT_NAME = "Administrador"


def _activacion_habilitada() -> bool:
    """True solo si la variable de activación específica vale ``true``."""
    return os.environ.get(ACTIVATION_ENV, "").strip().lower() == "true"


def _es_superusuario_activo(usuario) -> bool:
    """Superusuario que puede acceder al admin; no se modifica."""
    return bool(usuario.is_active and usuario.is_staff and usuario.is_superuser)


class Command(BaseCommand):
    help = (
        "Crea un superusuario de producción de forma segura e idempotente. "
        f"Solo se ejecuta si {ACTIVATION_ENV}=true. "
        f"Lee correo y contraseña desde {EMAIL_ENV} y {PASSWORD_ENV}. "
        "No imprime secretos, no modifica contraseñas existentes, no borra ni altera otros datos."
    )

    def handle(self, *args, **options):
        if not _activacion_habilitada():
            self.stdout.write(
                f"Sin cambios: define {ACTIVATION_ENV}=true para un despliegue controlado."
            )
            return

        User = get_user_model()

        email = os.environ.get(EMAIL_ENV, "").strip()
        if not email:
            raise CommandError(f"Define {EMAIL_ENV} con el correo del superusuario.")
        try:
            validate_email(email)
        except ValidationError:
            raise CommandError(f"{EMAIL_ENV} no contiene un correo válido.") from None
        email = User.objects.normalize_email(email)

        password = os.environ.get(PASSWORD_ENV)
        if password is None or password == "":
            raise CommandError(f"Define {PASSWORD_ENV} con una contraseña fuerte no versionada.")

        # No imprimir la contraseña ni incluirla en mensajes de error.
        try:
            password_validation.validate_password(password)
        except ValidationError as exc:
            raise CommandError("Contraseña inválida: " + "; ".join(exc.messages)) from None

        nombre = os.environ.get(NAME_ENV, "").strip() or DEFAULT_NAME

        with transaction.atomic():
            existente = User.objects.filter(email__iexact=email).first()
            if existente is not None:
                if _es_superusuario_activo(existente):
                    self.stdout.write(
                        self.style.SUCCESS(
                            "Ya existe un superusuario activo con ese correo; sin cambios."
                        )
                    )
                    return
                raise CommandError(
                    "Ya existe un usuario con ese correo que no es superusuario activo; "
                    "no se modificó nada."
                )

            try:
                with transaction.atomic():
                    User.objects.create_superuser(
                        email=email,
                        password=password,
                        nombre=nombre,
                        is_active=True,
                    )
            except IntegrityError:
                # Concurrencia: si ya se creó, no modificar contraseña ni datos.
                existente = User.objects.filter(email__iexact=email).first()
                if existente is not None and _es_superusuario_activo(existente):
                    self.stdout.write(
                        self.style.SUCCESS(
                            "Ya existe un superusuario activo con ese correo; sin cambios."
                        )
                    )
                    return
                raise CommandError(
                    "No se pudo crear el superusuario sin modificar datos existentes."
                ) from None

        self.stdout.write(
            self.style.SUCCESS(
                "Superusuario creado. No se muestra ni registra contraseña."
            )
        )
        self.stdout.write(
            f"Desactiva {ACTIVATION_ENV}=false y elimina {PASSWORD_ENV} del entorno "
            "después de verificar el acceso."
        )
