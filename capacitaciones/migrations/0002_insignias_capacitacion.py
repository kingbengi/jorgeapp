from django.db import migrations


INSIGNIAS = [
    {
        "clave": "PRIMER_CURSO",
        "titulo": "Primer curso completado",
        "descripcion": "Completó su primera capacitación verificada.",
        "icono": "book",
        "criterio": {"tipo": "cursos", "valor": 1},
    },
    {
        "clave": "CINCO_CURSOS",
        "titulo": "Cinco cursos completados",
        "descripcion": "Completó cinco capacitaciones verificadas.",
        "icono": "graduation",
        "criterio": {"tipo": "cursos", "valor": 5},
    },
]


def crear_insignias(apps, schema_editor):
    Insignia = apps.get_model("gamificacion", "Insignia")
    for datos in INSIGNIAS:
        Insignia.objects.get_or_create(clave=datos["clave"], defaults=datos)


def eliminar_insignias(apps, schema_editor):
    Insignia = apps.get_model("gamificacion", "Insignia")
    Insignia.objects.filter(clave__in=[d["clave"] for d in INSIGNIAS]).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("capacitaciones", "0001_initial"),
        ("gamificacion", "0002_initial"),
    ]

    operations = [
        migrations.RunPython(crear_insignias, eliminar_insignias),
    ]
