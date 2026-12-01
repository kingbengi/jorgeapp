from django.http import JsonResponse


def health(request):
    """Sondeo simple de disponibilidad para monitorización y contenedores."""
    return JsonResponse({"status": "ok"})
