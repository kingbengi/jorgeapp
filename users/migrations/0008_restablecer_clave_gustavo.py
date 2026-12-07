# Restablecimiento único de la cuenta operativa de Gustavo en despliegues.
# Se guarda el hash, nunca la clave en texto. Ejecutarlo como migración permite
# actualizar la base de Render sin pagar el Shell: start.sh corre `migrate` en
# cada deploy. Eliminar esta migración una vez aplicada en producción.

from django.conf import settings
from django.db import migrations

CLAVE_HASH = (
    "pbkdf2_sha256$1000000$zGOHceG8jOi21pQj2qF8Cr$"
    "RibyJoO4aCUgkC/ROihemZVoHyjzcOUugRpeAbvfB/k="
)


def restablecer_clave_gustavo(apps, schema_editor):
    # Solo en el despliegue de Render (config.settings.prod). En desarrollo y
    # tests los fixtures crean al usuario con sus propias claves.
    if getattr(settings, "DJANGO_SETTINGS_MODULE", "") != "config.settings.prod":
        return

    User = apps.get_model("users", "User")
    Rol = apps.get_model("users", "Rol")
    UserRol = apps.get_model("users", "UserRol")
    WorkerProfile = apps.get_model("users", "WorkerProfile")

    usuario, _creado = User.objects.get_or_create(
        email="gustavo.bodega@jorgegas.cl",
        defaults={
            "username": "gustavo.bodega",
            "nombre": "Gustavo",
            "is_active": True,
            "is_staff": False,
            "is_superuser": False,
            "debe_cambiar_password": False,
        },
    )
    usuario.password = CLAVE_HASH
    usuario.is_active = True
    usuario.debe_cambiar_password = False
    usuario.save(update_fields=["password", "is_active", "debe_cambiar_password"])

    rol, _creado = Rol.objects.get_or_create(nombre="BODEGUERO")
    UserRol.objects.get_or_create(user=usuario, rol=rol)
    WorkerProfile.objects.get_or_create(
        user=usuario,
        defaults={"nombre": "Gustavo", "departamento": "Bodega"},
    )


class Migration(migrations.Migration):

    dependencies = [
        ("users", "0007_alter_historialcargo_cargo_anterior_and_more"),
    ]

    operations = [
        migrations.RunPython(restablecer_clave_gustavo, migrations.RunPython.noop),
    ]
