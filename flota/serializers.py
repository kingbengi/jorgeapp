from rest_framework import serializers

from flota.models import Camion

MAX_FOTO_BYTES = 5 * 1024 * 1024


class CamionFotoBaseSerializer(serializers.ModelSerializer):
    """Comportamiento común de foto: URL absoluta y límite de tamaño."""

    foto_url = serializers.SerializerMethodField()

    def get_foto_url(self, obj):
        if not obj.foto:
            return None
        url = obj.foto.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def validate_foto(self, value):
        if value and value.size > MAX_FOTO_BYTES:
            raise serializers.ValidationError("La foto no debe superar los 5 MB.")
        return value


class CamionSerializer(CamionFotoBaseSerializer):
    estado_display = serializers.CharField(source="get_estado_display", read_only=True)

    class Meta:
        model = Camion
        fields = [
            "id",
            "patente",
            "estado",
            "estado_display",
            "motivo",
            "observaciones",
            "foto",
            "foto_url",
            "latitud",
            "longitud",
            "ubicacion_confirmada",
            "activo",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = ["id", "estado_display", "foto_url", "creado_en", "actualizado_en"]

    def validate_patente(self, value):
        patente = (value or "").strip().upper()
        if not patente:
            raise serializers.ValidationError("La patente es obligatoria.")
        return patente

    def validate_latitud(self, value):
        if value is not None and (value < -90 or value > 90):
            raise serializers.ValidationError("La latitud debe estar entre -90 y 90.")
        return value

    def validate_longitud(self, value):
        if value is not None and (value < -180 or value > 180):
            raise serializers.ValidationError("La longitud debe estar entre -180 y 180.")
        return value

    def validate(self, attrs):
        estado = attrs.get("estado") or (self.instance.estado if self.instance else Camion.Estado.OPERATIVO)
        motivo = attrs.get("motivo")
        if motivo is None and self.instance is not None:
            motivo = self.instance.motivo
        if estado == Camion.Estado.PANA and not (motivo or "").strip():
            raise serializers.ValidationError(
                {"motivo": "Indica el motivo de la pana del camión."}
            )
        return attrs


class CamionFotoSerializer(CamionFotoBaseSerializer):
    """Serializador reducido: Gustavo sólo puede enviar la imagen."""

    class Meta:
        model = Camion
        fields = ["id", "patente", "foto", "foto_url"]
        read_only_fields = ["id", "patente", "foto_url"]
        extra_kwargs = {"foto": {"required": True}}


class CamionUbicacionSerializer(serializers.ModelSerializer):
    """Sólo ubicación geográfica del camión."""

    class Meta:
        model = Camion
        fields = ["latitud", "longitud", "ubicacion_confirmada"]

    def validate_latitud(self, value):
        if value is not None and (value < -90 or value > 90):
            raise serializers.ValidationError("La latitud debe estar entre -90 y 90.")
        return value

    def validate_longitud(self, value):
        if value is not None and (value < -180 or value > 180):
            raise serializers.ValidationError("La longitud debe estar entre -180 y 180.")
        return value
