from rest_framework import serializers

from capacitaciones.models import Certificado, Curso, InscripcionCurso, Leccion, Pregunta


class LeccionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Leccion
        fields = ["id", "curso", "titulo", "contenido", "url", "orden"]
        read_only_fields = ["id"]


class PreguntaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Pregunta
        fields = ["id", "curso", "enunciado", "opciones", "respuesta_correcta", "orden"]
        read_only_fields = ["id"]

    def validate_opciones(self, value):
        if not isinstance(value, list) or len(value) < 2:
            raise serializers.ValidationError("Debe configurar al menos dos opciones.")
        return value

    def validate_respuesta_correcta(self, value):
        letra = str(value or "").strip().upper()
        if not letra:
            raise serializers.ValidationError("Debe indicar la opción correcta.")
        return letra


class PreguntaPublicaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Pregunta
        fields = ["id", "enunciado", "opciones", "orden"]


class CursoSerializer(serializers.ModelSerializer):
    categoria_display = serializers.CharField(source="get_categoria_display", read_only=True)
    inscrito = serializers.SerializerMethodField()
    progreso = serializers.SerializerMethodField()
    completado = serializers.SerializerMethodField()

    class Meta:
        model = Curso
        fields = [
            "id",
            "titulo",
            "descripcion",
            "categoria",
            "categoria_display",
            "nivel_requerido",
            "duracion_estimada",
            "nota_minima",
            "activo",
            "recompensa_xp",
            "recompensa_pjg",
            "inscrito",
            "progreso",
            "completado",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def _inscripcion(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        cache = getattr(obj, "inscripcion_usuario", None)
        if cache is not None:
            return cache[0] if cache else None
        return InscripcionCurso.objects.filter(user=request.user, curso=obj).first()

    def get_inscrito(self, obj):
        return self._inscripcion(obj) is not None

    def get_progreso(self, obj):
        inscripcion = self._inscripcion(obj)
        return int(inscripcion.progreso) if inscripcion else 0

    def get_completado(self, obj):
        inscripcion = self._inscripcion(obj)
        return bool(inscripcion and inscripcion.estado == InscripcionCurso.Estado.COMPLETADO)


class CursoDetalleSerializer(CursoSerializer):
    lecciones = LeccionSerializer(many=True, read_only=True)
    preguntas = serializers.SerializerMethodField()
    lecciones_completadas = serializers.SerializerMethodField()

    class Meta(CursoSerializer.Meta):
        fields = CursoSerializer.Meta.fields + [
            "lecciones",
            "preguntas",
            "lecciones_completadas",
        ]

    def get_preguntas(self, obj):
        return PreguntaPublicaSerializer(obj.preguntas.all(), many=True, context=self.context).data

    def get_lecciones_completadas(self, obj):
        inscripcion = self._inscripcion(obj)
        if not inscripcion:
            return []
        return list(inscripcion.lecciones_completadas.values_list("pk", flat=True))


class InscripcionSerializer(serializers.ModelSerializer):
    curso = CursoSerializer(read_only=True)
    usuario = serializers.CharField(source="user.email", read_only=True)
    lecciones_completadas = serializers.PrimaryKeyRelatedField(many=True, read_only=True)

    class Meta:
        model = InscripcionCurso
        fields = [
            "id",
            "usuario",
            "curso",
            "progreso",
            "estado",
            "nota",
            "intentos",
            "lecciones_completadas",
            "fecha_inicio",
            "fecha_finalizacion",
        ]


class CertificadoSerializer(serializers.ModelSerializer):
    curso = serializers.CharField(source="curso.titulo", read_only=True)

    class Meta:
        model = Certificado
        fields = ["id", "codigo", "curso", "nota", "fecha_emision", "anulado", "motivo_anulacion"]
