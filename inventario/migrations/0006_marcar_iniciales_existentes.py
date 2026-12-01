# Migración de datos: los movimientos creados por el formulario rápido antes
# de existir el campo `es_inicial` quedaron como ENTRADA normal. Se marcan como
# saldo inicial para que la fórmula operativa muestre el inicial declarado.
# El valor final no cambia: antes se sumaban desde 0, ahora fijan el inicial.

from django.db import migrations


def marcar_iniciales(apps, schema_editor):
    Movimiento = apps.get_model("inventario", "MovimientoInventario")
    Movimiento.objects.filter(
        observaciones__icontains="Inventario inicial · registro rápido",
        es_inicial=False,
    ).update(es_inicial=True)


def desmarcar_iniciales(apps, schema_editor):
    Movimiento = apps.get_model("inventario", "MovimientoInventario")
    Movimiento.objects.filter(
        observaciones__icontains="Inventario inicial · registro rápido",
        es_inicial=True,
    ).update(es_inicial=False)


class Migration(migrations.Migration):

    dependencies = [
        ("inventario", "0005_saldo_inicial"),
    ]

    operations = [
        migrations.RunPython(marcar_iniciales, desmarcar_iniciales),
    ]
