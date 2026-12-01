# Migración explícita del Módulo 3 (Control de Bodega).
#
# Compatibilidad histórica: los movimientos existentes de COMPRA/VENTA/MERMA
# se interpretan como cilindros LLENOS, con recuperacion=0 y
# estado_recuperacion=VACIO. No se reescriben cantidades ni se eliminan filas;
# los nuevos campos llegan con valores por defecto seguros y el snapshot
# `finales` se mantiene como total plano por compatibilidad de API.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='inventariodiario',
            name='conteo_fisico',
            field=models.JSONField(blank=True, default=dict, help_text='Conteo físico declarado al cerrar, por categoría y estado.'),
        ),
        migrations.AddField(
            model_name='inventariodiario',
            name='saldos',
            field=models.JSONField(blank=True, default=dict, help_text='Snapshot de saldos por categoría y estado, ej: {"5KG": {"LLENO": 2, "VACIO": 1, "TOTAL": 3}}.'),
        ),
        migrations.AddField(
            model_name='movimientoinventario',
            name='estado',
            field=models.CharField(choices=[('LLENO', 'Lleno'), ('VACIO', 'Vacío')], default='LLENO', max_length=5),
        ),
        migrations.AddField(
            model_name='movimientoinventario',
            name='estado_recuperacion',
            field=models.CharField(choices=[('LLENO', 'Lleno'), ('VACIO', 'Vacío')], default='VACIO', help_text='Estado de los cilindros recibidos a cambio.', max_length=5),
        ),
        migrations.AddField(
            model_name='movimientoinventario',
            name='recuperacion',
            field=models.PositiveIntegerField(default=0, help_text='Cantidad recibida a cambio (vacíos en venta con intercambio).'),
        ),
        migrations.AlterField(
            model_name='inventariodiario',
            name='finales',
            field=models.JSONField(blank=True, default=dict, help_text='Snapshot de finales totales por categoría, ej: {"5KG": 3}. Se conserva por compatibilidad.'),
        ),
        migrations.AlterField(
            model_name='movimientoinventario',
            name='tipo',
            field=models.CharField(choices=[('COMPRA', 'Compra'), ('VENTA', 'Venta'), ('MERMA', 'Merma'), ('ENTRADA', 'Entrada'), ('SALIDA', 'Salida'), ('DEVOLUCION', 'Devolución'), ('INTERCAMBIO', 'Intercambio'), ('CANJE', 'Canje con proveedor')], max_length=20),
        ),
    ]
