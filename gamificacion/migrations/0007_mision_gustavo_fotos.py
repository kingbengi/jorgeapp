from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


CLAVE_MISION = "05-foto-camion"
GUSTAVO_USERNAME = "gustavo.bodega"
GUSTAVO_EMAIL = "gustavo.bodega@jorgegas.cl"


def asignar_mision_a_gustavo(apps, schema_editor):
    Mision = apps.get_model("gamificacion", "Misión")
    User = apps.get_model("users", "User")
    # En el estado histórico de las migraciones `username` puede no existir
    # todavía; el email identifica de forma estable a la cuenta de Gustavo.
    gustavo = User.objects.filter(email__iexact=GUSTAVO_EMAIL).first()
    if gustavo:
        Mision.objects.filter(clave=CLAVE_MISION).update(usuario=gustavo)


def desasignar_mision(apps, schema_editor):
    Mision = apps.get_model("gamificacion", "Misión")
    Mision.objects.filter(clave=CLAVE_MISION).update(usuario=None)


class Migration(migrations.Migration):

    dependencies = [
        ("gamificacion", "0006_misiones_fotos"),
    ]

    operations = [
        migrations.AddField(
            model_name="misión",
            name="usuario",
            field=models.ForeignKey(
                blank=True,
                help_text="Si se indica, la misión es exclusiva de ese trabajador; vacío = misión global.",
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="misiones_asignadas",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.RunPython(asignar_mision_a_gustavo, desasignar_mision),
    ]
