# Las salidas pasan a usar el catálogo de camiones del módulo `flota`.
# El modelo temporal de inventario no tiene registros, por lo que se elimina
# sin pérdida de información.

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('flota', '0002_camiones_iniciales'),
        ('inventario', '0009_camiones_salidas'),
    ]

    operations = [
        migrations.AlterField(
            model_name='salidacamion',
            name='camion',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='salidas', to='flota.camion'),
        ),
        migrations.DeleteModel(
            name='Camion',
        ),
    ]
