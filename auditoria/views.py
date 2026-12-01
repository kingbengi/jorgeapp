from rest_framework import generics

from config.params import id_o_none

from auditoria.models import AuditoriaLog
from auditoria.serializers import AuditoriaLogSerializer


class AuditoriaLogListView(generics.ListAPIView):
    """Listado de logs de auditoría (acceso restringido a administradores)."""

    serializer_class = AuditoriaLogSerializer

    def get_permissions(self):
        from users.permissions import IsAdministrador

        return [IsAdministrador()]

    def get_queryset(self):
        queryset = AuditoriaLog.objects.select_related("usuario").all()
        usuario_id = id_o_none(self.request.query_params.get("usuario"))
        entidad = self.request.query_params.get("entidad")
        if usuario_id is not None:
            queryset = queryset.filter(usuario_id=usuario_id)
        if entidad:
            queryset = queryset.filter(entidad=entidad)
        return queryset.order_by("-fecha")
