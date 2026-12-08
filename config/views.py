from django.http import JsonResponse


def health(request):
    """Sondeo simple de disponibilidad para monitorización y contenedores."""
    return JsonResponse({"status": "ok"})


def index(request):
    """Página de inicio: enumera los endpoints disponibles."""
    return JsonResponse(
        {
            "nombre": "JorgeGas API",
            "estado": "ok",
            "endpoints": {
                "salud": "/health/",
                "admin": "/admin/",
                "auth": "/api/auth/",
                "usuarios": "/api/users/",
                "gamificacion": "/api/gamificacion/",
                "inventario": "/api/inventario/",
                "flota": "/api/flota/",
                "auditoria": "/api/auditoria/",
                "estadisticas": "/api/estadisticas/",
                "capacitaciones": "/api/capacitaciones/",
            },
        }
    )
