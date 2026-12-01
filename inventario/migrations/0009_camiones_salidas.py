# Catálogo de camiones y detalle de salidas por conteo. No altera conteos ni
# movimientos históricos: solo agrega información verificable a los nuevos registros.

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0008_conteo_por_categoria'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Camion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('patente', models.CharField(help_text='Patente del camión.', max_length=20, unique=True)),
                ('numero', models.CharField(blank=True, default='', help_text='Número interno opcional.', max_length=20)),
                ('activo', models.BooleanField(default=True)),
                ('creado_en', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'verbose_name': 'Camión',
                'verbose_name_plural': 'Camiones',
                'ordering': ['numero', 'patente'],
            },
        ),
        migrations.CreateModel(
            name='SalidaCamion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('cantidad', models.PositiveIntegerField(default=1)),
                ('hora', models.TimeField(blank=True, null=True)),
                ('observaciones', models.TextField(blank=True, default='')),
                ('registrado_en', models.DateTimeField(auto_now_add=True)),
                ('camion', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='salidas', to='inventario.camion')),
                ('conteo', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='salidas_camiones', to='inventario.conteobodega')),
                ('usuario', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='salidas_camiones', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'verbose_name': 'Salida de camión',
                'verbose_name_plural': 'Salidas de camiones',
                'ordering': ['hora', 'registrado_en'],
            },
        ),
    ]
