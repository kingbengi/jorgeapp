from rest_framework import serializers

from gamificacion.models import EventoGamificacion, Insignia, Misión, UsuarioInsignia


class MisiónSerializer(serializers.ModelSerializer):
    class Meta:
        model = Misión
        fields = [
            "id",
            "clave",
            "titulo",
            "descripcion",
            "frecuencia",
            "metrica",
            "objetivo",
            "recompensa_xp",
            "recompensa_monedas",
            "activa",
            "usuario",
        ]


class MisionProgresoSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    clave = serializers.CharField()
    titulo = serializers.CharField()
    descripcion = serializers.CharField()
    frecuencia = serializers.CharField()
    metrica = serializers.CharField()
    objetivo = serializers.IntegerField()
    recompensa_xp = serializers.IntegerField()
    recompensa_monedas = serializers.IntegerField()
    activa = serializers.BooleanField()
    actual = serializers.IntegerField()
    progreso = serializers.IntegerField()
    completada = serializers.BooleanField()
    periodo = serializers.CharField()


class InsigniaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Insignia
        fields = ["id", "clave", "titulo", "descripcion", "icono", "criterio"]


class EventoGamificacionSerializer(serializers.ModelSerializer):
    class Meta:
        model = EventoGamificacion
        fields = [
            "id",
            "tipo",
            "puntos",
            "descripcion",
            "origen_tipo",
            "origen_id",
            "periodo",
            "fecha",
        ]
        read_only_fields = fields


class UsuarioInsigniaSerializer(serializers.ModelSerializer):
    insignia = InsigniaSerializer(read_only=True)

    class Meta:
        model = UsuarioInsignia
        fields = ["id", "insignia", "fecha_concesion", "motivo"]
