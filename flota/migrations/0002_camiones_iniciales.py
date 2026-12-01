from django.db import migrations

OPERATIVOS = [
    "WBFG59",
    "WBFS94",
    "WDDP41",
    "WDDD37",
    "WDDC45",
    "LBCW71",
    "LZFX91",
    "LYHS19",
    "PBKB90",
    "LZGB82",
    "PFBP84",
    "KZZX74",
    "LYHR97",
    "LZFX62",
    "PFBP94",
]

CON_PANA = {
    "PBKB32": "PANA TURBO E INYECTORES",
    "KPXS30": "PANA TEMPERATURA",
    "PJPP54": "MOTOR GOLPEANDO",
    "PBKB89": "CAJON ROTO",
}


def crear_camiones_iniciales(apps, schema_editor):
    """Carga la flota inicial entregada por la operación.

    Es idempotente: usa ``get_or_create`` por patente y no sobrescribe los
    cambios que ya haya hecho un administrador.
    """
    Camion = apps.get_model("flota", "Camion")
    for patente in OPERATIVOS:
        Camion.objects.get_or_create(
            patente=patente,
            defaults={"estado": "OPERATIVO", "motivo": "", "activo": True},
        )
    for patente, motivo in CON_PANA.items():
        Camion.objects.get_or_create(
            patente=patente,
            defaults={"estado": "PANA", "motivo": motivo, "activo": True},
        )


class Migration(migrations.Migration):

    dependencies = [
        ("flota", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(crear_camiones_iniciales, migrations.RunPython.noop),
    ]
