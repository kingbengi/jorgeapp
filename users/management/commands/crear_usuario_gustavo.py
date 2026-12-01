"""Creación idempotente del usuario Gustavo con contraseña temporal segura."""

import getpass
import os

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from users.services import asegurar_usuario_gustavo

VARIABLE_PASSWORD = "JORGEGAS_GUSTAVO_PASSWORD"


class Command(BaseCommand):
    help = (
        "Crea el usuario Gustavo (Bodega, Subencargado, rol BODEGUERO) si no existe. "
        "La contraseña se solicita por prompt o se lee de una variable de entorno; "
        "nunca se muestra ni se guarda en el repositorio o en logs."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--password-desde-entorno",
            action="store_true",
            help=f"Lee la contraseña temporal desde {VARIABLE_PASSWORD} (útil en CI).",
        )
        parser.add_argument(
            "--reset-password",
            action="store_true",
            help="Actualiza la contraseña aunque el usuario Gustavo ya exista.",
        )

    def handle(self, *args, **options):
        password = None
        if options["password_desde_entorno"] or os.environ.get(VARIABLE_PASSWORD):
            password = os.environ.get(VARIABLE_PASSWORD)
            if not password:
                raise CommandError(
                    f"Define {VARIABLE_PASSWORD} antes de usar --password-desde-entorno."
                )
        else:
            password = getpass.getpass("Contraseña temporal para Gustavo: ")
            confirmacion = getpass.getpass("Repita la contraseña temporal: ")
            if password != confirmacion:
                raise CommandError("Las contraseñas no coinciden; no se creó ningún usuario.")

        try:
            usuario, creado = asegurar_usuario_gustavo(
                password, forzar_password=options["reset_password"]
            )
        except ValidationError as exc:
            mensaje = getattr(exc, "message_dict", None) or "; ".join(exc.messages)
            raise CommandError(f"No se pudo crear el usuario: {mensaje}") from None

        if creado:
            estado = "creado"
        elif options["reset_password"]:
            estado = "verificado (contraseña actualizada)"
        else:
            estado = "verificado (ya existía, contraseña conservada)"
        self.stdout.write(
            self.style.SUCCESS(
                f"Usuario Gustavo {estado}: {usuario.email} (id={usuario.pk}, "
                f"username={usuario.username})."
            )
        )
        self.stdout.write(
            "Cuenta activa, rol BODEGUERO, cargo SUBENCARGADO_BODEGA y cambio de "
            "contraseña obligatorio en el primer inicio de sesión."
        )
        self.stdout.write(
            "La contraseña temporal no se muestra. Entréguela por un canal seguro "
            "y no la guarde en el repositorio ni en logs."
        )
