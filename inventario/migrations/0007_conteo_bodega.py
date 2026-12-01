# Nuevo módulo de conteo físico. No modifica ni reinterpreta los movimientos
# históricos: es un registro independiente con su propio responsable y auditoría.

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0006_marcar_iniciales_existentes'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ConteoBodega',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fecha', models.DateField()),
                ('salidas_manana', models.PositiveIntegerField(default=0, verbose_name='Salidas de camiones en la mañana')),
                ('en_bodega', models.PositiveIntegerField(default=0, verbose_name='Bodega')),
                ('cambios', models.PositiveIntegerField(default=0, verbose_name='Cambios')),
                ('pallets', models.PositiveIntegerField(default=0, verbose_name='Pallets')),
                ('camiones_local', models.PositiveIntegerField(default=0, verbose_name='Camiones en el local')),
                ('observaciones', models.TextField(blank=True, default='')),
                ('registrado_en', models.DateTimeField(auto_now_add=True)),
                ('usuario', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='conteos_bodega', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'verbose_name': 'Conteo de bodega',
                'verbose_name_plural': 'Conteos de bodega',
                'ordering': ['-fecha', '-registrado_en'],
            },
        ),
    ]
