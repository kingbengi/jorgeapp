from rest_framework import serializers

from auditoria.models import AuditoriaLog


class AuditoriaLogSerializer(serializers.ModelSerializer):
    usuario_email = serializers.CharField(source="usuario.email", read_only=True)

    class Meta:
        model = AuditoriaLog
        fields = [
            "id",
            "usuario",
            "usuario_email",
            "accion",
            "entidad",
            "entidad_id",
            "detalle",
            "resultado",
            "fecha",
        ]
        read_only_fields = fields
