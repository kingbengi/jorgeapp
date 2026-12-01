# Migración segura: elimina eventos duplicados históricos antes de imponer
# unicidad. No revierte XP ya otorgado; solo evita nuevos duplicados.

from django.conf import settings
from django.db import migrations, models
from django.db.models import Count, Min


def eliminar_eventos_duplicados(apps, schema_editor):
    Evento = apps.get_model("gamificacion", "EventoGamificacion")
    campos = ("user_id", "tipo", "origen_tipo", "origen_id", "periodo")
    grupos = (
        Evento.objects.values(*campos)
        .annotate(total=Count("id"), primer_id=Min("id"))
        .filter(total__gt=1)
    )
    for grupo in grupos:
        filtros = {campo: grupo[campo] for campo in campos}
        Evento.objects.filter(**filtros).exclude(id=grupo["primer_id"]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('gamificacion', '0002_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RunPython(eliminar_eventos_duplicados, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name='eventogamificacion',
            constraint=models.UniqueConstraint(
                fields=('user', 'tipo', 'origen_tipo', 'origen_id', 'periodo'),
                name='evento_gamificacion_unico_por_origen',
            ),
        ),
    ]
