from django.db import migrations, models


MISIONES = [
    {
        "clave": "04-foto-perfil",
        "titulo": "Agrega tu foto de perfil",
        "descripcion": "Sube una foto de perfil para personalizar tu personaje.",
        "metrica": "FOTO_PERFIL",
        "recompensa_xp": 15,
        "recompensa_monedas": 5,
    },
    {
        "clave": "05-foto-camion",
        "titulo": "Sube una foto de camión",
        "descripcion": "Agrega la foto de un camión de la flota para mantener el registro al día.",
        "metrica": "FOTO_CAMION",
        "recompensa_xp": 15,
        "recompensa_monedas": 5,
    },
]


def crear_misiones_fotos(apps, schema_editor):
    Mision = apps.get_model("gamificacion", "Misión")
    for mision in MISIONES:
        Mision.objects.update_or_create(
            clave=mision["clave"],
            defaults={
                "titulo": mision["titulo"],
                "descripcion": mision["descripcion"],
                "frecuencia": "UNICA",
                "metrica": mision["metrica"],
                "objetivo": 1,
                "recompensa_xp": mision["recompensa_xp"],
                "recompensa_monedas": mision["recompensa_monedas"],
                "activa": True,
            },
        )


def eliminar_misiones_fotos(apps, schema_editor):
    Mision = apps.get_model("gamificacion", "Misión")
    Mision.objects.filter(clave__in=[m["clave"] for m in MISIONES]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("gamificacion", "0005_misiones_operativas"),
    ]

    operations = [
        migrations.AlterField(
            model_name="misión",
            name="frecuencia",
            field=models.CharField(
                choices=[
                    ("DIARIA", "Diaria"),
                    ("SEMANAL", "Semanal"),
                    ("UNICA", "Única"),
                ],
                default="DIARIA",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name="misión",
            name="metrica",
            field=models.CharField(
                choices=[
                    ("REGISTROS", "Registros de movimientos"),
                    ("XP", "Experiencia ganada"),
                    ("INGRESOS", "Ingresos registrados"),
                    ("SALIDAS", "Salidas registradas"),
                    ("INVENTARIO_INICIAL", "Inventario inicial registrado"),
                    ("CONTEO_BODEGA", "Conteo de bodega"),
                    ("ASISTENCIA", "Reporte de asistencia diario"),
                    ("CAMIONES", "Recarga y descarga de camiones"),
                    ("FOTO_PERFIL", "Foto de perfil agregada"),
                    ("FOTO_CAMION", "Foto de camión subida"),
                ],
                default="REGISTROS",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name="eventogamificacion",
            name="tipo",
            field=models.CharField(
                choices=[
                    ("XP_OTORGADO", "XP otorgado"),
                    ("MOVIMIENTO_REGISTRADO", "Movimiento registrado"),
                    ("INVENTARIO_INICIAL", "Inventario inicial registrado"),
                    ("CONTEO_BODEGA", "Conteo de bodega registrado"),
                    ("ASISTENCIA_DIARIA", "Asistencia diaria reportada"),
                    ("CAMION_RECARGA", "Recarga de camión registrada"),
                    ("CAMION_DESCARGA", "Descarga de camión registrada"),
                    ("FOTO_PERFIL", "Foto de perfil agregada"),
                    ("FOTO_CAMION", "Foto de camión subida"),
                    ("MISSION_COMPLETADA", "Misión completada"),
                    ("BADGE_OTORGADO", "Insignia otorgada"),
                ],
                max_length=30,
            ),
        ),
        migrations.RunPython(crear_misiones_fotos, eliminar_misiones_fotos),
    ]
