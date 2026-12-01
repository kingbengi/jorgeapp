# Migración segura: el nuevo marcador `es_inicial` nace en False para todas las
# filas existentes, por lo que ningún movimiento histórico cambia de sentido.
# Solo los registros nuevos creados desde "Inventario inicial" lo activan.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0004_bodegas'),
    ]

    operations = [
        migrations.AddField(
            model_name='movimientoinventario',
            name='es_inicial',
            field=models.BooleanField(default=False, help_text='Marca el saldo inicial declarado de la jornada. Establece el stock en lugar de sumarlo; no altera los movimientos históricos.'),
        ),
    ]
