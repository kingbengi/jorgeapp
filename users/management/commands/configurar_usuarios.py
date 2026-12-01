"""Configura los usuarios base del sistema de forma idempotente.

Deja:
- kingbengi como administrador (rol ADMINISTRADOR)
- Gustavo como subencargado de bodega (rol BODEGUERO, cargo SUBENCARGADO_BODEGA)
- Jorge David como bodeguero (rol BODEGUERO, cargo BODEGUERO)

Elimina otros usuarios con rol ADMINISTRADOR/ADMIN distintos de kingbengi.
Las contraseñas se leen desde variables de entorno; no se imprimen ni se registran.
"""

import getpass
import os

from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q

from auditoria.services import registrar_auditoria
from users.choices import Cargo
from users.models import HistorialCargo, Rol, User, UserRol, WorkerProfile
from users.services import GUSTAVO_EMAIL, asegurar_usuario_gustavo

ENV_KINGBENGI = "JORGEGAS_KINGBENGI_PASSWORD"
ENV_GUSTAVO = "JORGEGAS_GUSTAVO_PASSWORD"
ENV_JORGE = "JORGEGAS_JORGEDAVID_PASSWORD"

KINGBENGI_EMAIL = "kingbengi@jorgegas.cl"
KINGBENGI_NOMBRE = "kingbengi"
JORGE_EMAIL = "jorgedavid@jorgegas.cl"
JORGE_NOMBRE = "Jorge David"


def _leer_password(env_var, label, options):
    if options["passwords_desde_entorno"] or os.environ.get(env_var):
        password = os.environ.get(env_var)
        if not password:
            raise CommandError(f"Define {env_var} antes de usar --passwords-desde-entorno.")
        return password
    password = getpass.getpass(f"Contraseña temporal para {label}: ")
    confirmacion = getpass.getpass(f"Repita la contraseña temporal para {label}: ")
    if password != confirmacion:
        raise CommandError(f"Las contraseñas de {label} no coinciden; no se aplicaron cambios.")
    return password


class Command(BaseCommand):
    help = "Configura kingbengi como admin, Gustavo como subbodeguero y Jorge David como bodeguero."

    def add_arguments(self, parser):
        parser.add_argument(
            "--passwords-desde-entorno",
            action="store_true",
            help=(
                "Lee contraseñas desde variables de entorno "
                f"({ENV_KINGBENGI}, {ENV_GUSTAVO}, {ENV_JORGE})."
            ),
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Muestra los cambios sin aplicarlos.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        dry_run = options["dry_run"]

        kingbengi_password = _leer_password(ENV_KINGBENGI, "kingbengi", options)
        gustavo_password = _leer_password(ENV_GUSTAVO, "Gustavo", options)
        jorge_password = _leer_password(ENV_JORGE, "Jorge David", options)

        for label, pwd in (
            ("kingbengi", kingbengi_password),
            ("Gustavo", gustavo_password),
            ("Jorge David", jorge_password),
        ):
            try:
                password_validation.validate_password(pwd)
            except ValidationError as exc:
                raise CommandError(f"Contraseña inválida para {label}: {'; '.join(exc.messages)}")

        if dry_run:
            self.stdout.write(self.style.WARNING("DRY RUN: no se aplicarán cambios."))

        # Roles base
        rol_admin, _ = Rol.objects.get_or_create(nombre="ADMINISTRADOR")
        Rol.objects.get_or_create(nombre="ADMIN")
        rol_bodeguero, _ = Rol.objects.get_or_create(nombre="BODEGUERO")

        # 1) Kingbengi admin
        kingbengi, creado = User.objects.get_or_create(
            email=KINGBENGI_EMAIL,
            defaults={
                "username": "kingbengi",
                "nombre": KINGBENGI_NOMBRE,
                "is_active": True,
                "is_staff": True,
                "is_superuser": True,
                "debe_cambiar_password": True,
            },
        )
        if creado:
            kingbengi.set_password(kingbengi_password)
            if not dry_run:
                kingbengi.save()
            self.stdout.write(self.style.SUCCESS(f"Admin creado: {kingbengi.email}"))
        else:
            cambios = []
            if kingbengi.nombre != KINGBENGI_NOMBRE:
                kingbengi.nombre = KINGBENGI_NOMBRE
                cambios.append("nombre")
            if not kingbengi.is_staff:
                kingbengi.is_staff = True
                cambios.append("is_staff")
            if not kingbengi.is_superuser:
                kingbengi.is_superuser = True
                cambios.append("is_superuser")
            if not kingbengi.is_active:
                kingbengi.is_active = True
                cambios.append("is_active")
            if cambios and not dry_run:
                kingbengi.save(update_fields=cambios)
            self.stdout.write(f"Admin verificado: {kingbengi.email} ({', '.join(cambios) or 'sin cambios'})")

        if not dry_run:
            UserRol.objects.get_or_create(user=kingbengi, rol=rol_admin)
            # Quitar rol BODEGUERO si lo tuviera (admin no es bodeguero)
            UserRol.objects.filter(user=kingbengi, rol=rol_bodeguero).delete()

        # Perfil de kingbengi (admin general, no cargo de bodega)
        perfil_king, _ = WorkerProfile.objects.get_or_create(
            user=kingbengi,
            defaults={
                "nombre": KINGBENGI_NOMBRE,
                "departamento": "Administración",
                "cargo": "Encargado del programa",
                "cargo_codigo": Cargo.BODEGUERO,
            },
        )
        if not dry_run:
            perfil_king.nombre = KINGBENGI_NOMBRE
            perfil_king.departamento = "Administración"
            perfil_king.cargo = "Encargado del programa"
            # cargo_codigo se mantiene en un valor válido del modelo; la UI/serializer lo muestra como admin.
            perfil_king.save(update_fields=["nombre", "departamento", "cargo", "fecha_actualizacion"])

        # 2) Eliminar otros admins
        otros_admins = (
            User.objects.filter(
                Q(user_roles__rol__nombre__in=["ADMINISTRADOR", "ADMIN"]) | Q(is_superuser=True) | Q(is_staff=True)
            )
            .exclude(pk=kingbengi.pk)
            .exclude(email__in=[KINGBENGI_EMAIL, GUSTAVO_EMAIL, JORGE_EMAIL])
            .distinct()
        )
        for admin in otros_admins:
            self.stdout.write(self.style.WARNING(f"Eliminando admin: {admin.email} (id={admin.pk})"))
            if not dry_run:
                registrar_auditoria(
                    usuario=kingbengi if kingbengi.pk else None,
                    accion="ELIMINAR_USUARIO",
                    entidad="USUARIO",
                    entidad_id=admin.pk,
                    detalle={"email": admin.email, "motivo": "Limpieza: solo kingbengi es administrador"},
                )
                admin.delete()

        # 3) Gustavo subbodeguero
        gustavo, creado_g = asegurar_usuario_gustavo(gustavo_password)
        self.stdout.write(self.style.SUCCESS(f"Gustavo {'creado' if creado_g else 'verificado'}: {gustavo.email}"))
        if not dry_run:
            perfil_g, _ = WorkerProfile.objects.get_or_create(
                user=gustavo,
                defaults={
                    "nombre": "Gustavo",
                    "departamento": "Bodega",
                    "cargo": Cargo.SUBENCARGADO_BODEGA.label,
                    "cargo_codigo": Cargo.SUBENCARGADO_BODEGA,
                },
            )
            if perfil_g.cargo_codigo != Cargo.SUBENCARGADO_BODEGA:
                anterior = perfil_g.cargo_efectivo() or Cargo.BODEGUERO
                perfil_g.cargo_codigo = Cargo.SUBENCARGADO_BODEGA
                perfil_g.cargo = Cargo.SUBENCARGADO_BODEGA.label
                perfil_g.save(update_fields=["cargo", "cargo_codigo", "fecha_actualizacion"])
                HistorialCargo.objects.create(
                    usuario=gustavo,
                    cargo_anterior=anterior,
                    cargo_nuevo=Cargo.SUBENCARGADO_BODEGA,
                    administrador=kingbengi,
                    motivo="Configuración inicial: Gustavo es subencargado de bodega.",
                )
            UserRol.objects.get_or_create(user=gustavo, rol=rol_bodeguero)

        # 4) Jorge David bodeguero
        jorge, creado_j = User.objects.get_or_create(
            email=JORGE_EMAIL,
            defaults={
                "nombre": JORGE_NOMBRE,
                "is_active": True,
                "is_staff": False,
                "is_superuser": False,
                "debe_cambiar_password": True,
            },
        )
        if creado_j:
            jorge.set_password(jorge_password)
            if not dry_run:
                jorge.save()
            self.stdout.write(self.style.SUCCESS(f"Jorge David creado: {jorge.email}"))
        else:
            cambios = []
            if jorge.nombre != JORGE_NOMBRE:
                jorge.nombre = JORGE_NOMBRE
                cambios.append("nombre")
            if jorge.is_staff or jorge.is_superuser:
                jorge.is_staff = False
                jorge.is_superuser = False
                cambios.extend(["is_staff", "is_superuser"])
            if not jorge.is_active:
                jorge.is_active = True
                cambios.append("is_active")
            if cambios and not dry_run:
                jorge.save(update_fields=list(dict.fromkeys(cambios)))
            self.stdout.write(f"Jorge David verificado: {jorge.email} ({', '.join(cambios) or 'sin cambios'})")

        if not dry_run:
            UserRol.objects.get_or_create(user=jorge, rol=rol_bodeguero)
            # Jorge David no debe ser admin
            UserRol.objects.filter(user=jorge, rol__nombre__in=["ADMINISTRADOR", "ADMIN"]).delete()
            perfil_j, _ = WorkerProfile.objects.get_or_create(
                user=jorge,
                defaults={
                    "nombre": JORGE_NOMBRE,
                    "departamento": "Bodega",
                    "cargo": Cargo.BODEGUERO.label,
                    "cargo_codigo": Cargo.BODEGUERO,
                },
            )
            if perfil_j.cargo_codigo != Cargo.BODEGUERO or perfil_j.nombre != JORGE_NOMBRE:
                anterior = perfil_j.cargo_efectivo() or Cargo.BODEGUERO
                perfil_j.cargo_codigo = Cargo.BODEGUERO
                perfil_j.cargo = Cargo.BODEGUERO.label
                perfil_j.nombre = JORGE_NOMBRE
                perfil_j.departamento = "Bodega"
                perfil_j.save(update_fields=["nombre", "departamento", "cargo", "cargo_codigo", "fecha_actualizacion"])
                if anterior != Cargo.BODEGUERO:
                    HistorialCargo.objects.create(
                        usuario=jorge,
                        cargo_anterior=anterior,
                        cargo_nuevo=Cargo.BODEGUERO,
                        administrador=kingbengi,
                        motivo="Configuración inicial: Jorge David es bodeguero.",
                    )

        if dry_run:
            transaction.set_rollback(True)
            self.stdout.write(self.style.WARNING("DRY RUN finalizado: se revirtieron los cambios."))
        else:
            self.stdout.write(self.style.SUCCESS("Configuración de usuarios aplicada."))
            self.stdout.write(f"- Admin: {KINGBENGI_EMAIL}")
            self.stdout.write(f"- Subbodeguero: {gustavo.email}")
            self.stdout.write(f"- Bodeguero: {JORGE_EMAIL}")