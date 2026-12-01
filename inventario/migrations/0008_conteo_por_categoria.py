# El conteo pasa a registrarse por categoría (5/11/15/45 KG). No hay registros
# previos en producción; el campo nace opcional para mantener la migración segura.

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0007_conteo_bodega'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='conteobodega',
            name='categoria',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='conteos_bodega', to='inventario.categoriacilindro', verbose_name='Categoría'),
        ),
        migrations.AddConstraint(
            model_name='conteobodega',
            constraint=models.UniqueConstraint(fields=('fecha', 'categoria'), name='conteo_bodega_fecha_categoria_unica'),
        ),
    ]
