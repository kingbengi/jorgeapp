# Migración segura: crea el catálogo de bodegas y agrega una referencia opcional
# a los movimientos. Las filas históricas conservan `bodega = NULL`, por lo que
# su interpretación y los saldos calculados no cambian.

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0003_solicitudajuste'),
    ]

    operations = [
        migrations.CreateModel(
            name='Bodega',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(help_text='Nombre de la bodega.', max_length=100, unique=True)),
                ('codigo', models.SlugField(blank=True, help_text='Código corto opcional, ej: bodega-central.', max_length=30, null=True, unique=True)),
                ('direccion', models.CharField(blank=True, default='', max_length=255)),
                ('descripcion', models.TextField(blank=True, default='')),
                ('activa', models.BooleanField(default=True)),
                ('creado_en', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'verbose_name': 'Bodega',
                'verbose_name_plural': 'Bodegas',
                'ordering': ['nombre'],
            },
        ),
        migrations.AddField(
            model_name='movimientoinventario',
            name='bodega',
            field=models.ForeignKey(blank=True, help_text='Bodega origen/destino. Vacío = bodega global histórica.', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='movimientos_bodega', to='inventario.bodega'),
        ),
    ]
