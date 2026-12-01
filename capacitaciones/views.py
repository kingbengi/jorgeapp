from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Prefetch, Q
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from config.params import id_o_none

from capacitaciones import services
from capacitaciones.models import Certificado, Curso, InscripcionCurso, Leccion, Pregunta
from capacitaciones.serializers import (
    CertificadoSerializer,
    CursoDetalleSerializer,
    CursoSerializer,
    InscripcionSerializer,
    LeccionSerializer,
    PreguntaSerializer,
)
from users.permissions import IsAdministrador, PuedeAcceder
from users.services import es_administrador


def _nivel_usuario(user):
    perfil = getattr(user, "worker_profile", None)
    return int(perfil.nivel) if perfil else 1


def _cursos_queryset(request):
    consulta = Curso.objects.all()
    administrador = es_administrador(request.user)
    ver_todos = str(request.query_params.get("todos", "")).lower() in ("1", "true", "si")
    if not administrador or not ver_todos:
        consulta = consulta.filter(activo=True)
    categoria = request.query_params.get("categoria")
    if categoria:
        consulta = consulta.filter(categoria=categoria)
    if not administrador:
        consulta = consulta.filter(
            Q(nivel_requerido__isnull=True) | Q(nivel_requerido__lte=_nivel_usuario(request.user))
        )
    return consulta.annotate(lecciones_count=Count("lecciones", distinct=True)).prefetch_related(
        Prefetch(
            "inscripciones",
            queryset=InscripcionCurso.objects.filter(user=request.user),
            to_attr="inscripcion_usuario",
        )
    )


def _error_respuesta(exc):
    return ValidationError(exc.message_dict or {"detail": exc.messages})


class CursoListCreateView(generics.ListCreateAPIView):
    serializer_class = CursoSerializer

    def get_permissions(self):
        return [IsAdministrador()] if self.request.method != "GET" else [PuedeAcceder()]

    def get_queryset(self):
        return _cursos_queryset(self.request)


class CursoDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = CursoDetalleSerializer

    def get_permissions(self):
        return [IsAdministrador()] if self.request.method != "GET" else [PuedeAcceder()]

    def get_queryset(self):
        return _cursos_queryset(self.request).prefetch_related("lecciones", "preguntas")


class LeccionListCreateView(generics.ListCreateAPIView):
    serializer_class = LeccionSerializer
    permission_classes = [IsAdministrador]

    def get_queryset(self):
        consulta = Leccion.objects.select_related("curso").all()
        curso = id_o_none(self.request.query_params.get("curso"))
        if curso is not None:
            consulta = consulta.filter(curso_id=curso)
        return consulta


class LeccionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LeccionSerializer
    permission_classes = [IsAdministrador]
    queryset = Leccion.objects.select_related("curso").all()


class PreguntaListCreateView(generics.ListCreateAPIView):
    serializer_class = PreguntaSerializer
    permission_classes = [IsAdministrador]

    def get_queryset(self):
        consulta = Pregunta.objects.select_related("curso").all()
        curso = id_o_none(self.request.query_params.get("curso"))
        if curso is not None:
            consulta = consulta.filter(curso_id=curso)
        return consulta


class PreguntaDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PreguntaSerializer
    permission_classes = [IsAdministrador]
    queryset = Pregunta.objects.select_related("curso").all()


class InscribirseView(APIView):
    permission_classes = [PuedeAcceder]

    def post(self, request, curso_id):
        try:
            inscripcion, creada = services.inscribir(request.user, curso_id)
        except DjangoValidationError as exc:
            raise _error_respuesta(exc)
        datos = InscripcionSerializer(inscripcion, context={"request": request}).data
        return Response(datos, status=status.HTTP_201_CREATED if creada else status.HTTP_200_OK)


class MisInscripcionesView(generics.ListAPIView):
    serializer_class = InscripcionSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        return (
            InscripcionCurso.objects.filter(user=self.request.user)
            .select_related("curso")
            .prefetch_related("lecciones_completadas")
        )


class InscripcionDetailView(generics.RetrieveAPIView):
    serializer_class = InscripcionSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        consulta = InscripcionCurso.objects.select_related("curso").prefetch_related("lecciones_completadas")
        if not es_administrador(self.request.user):
            consulta = consulta.filter(user=self.request.user)
        return consulta


class AdminInscripcionesView(generics.ListAPIView):
    serializer_class = InscripcionSerializer
    permission_classes = [IsAdministrador]

    def get_queryset(self):
        consulta = InscripcionCurso.objects.select_related("curso", "user").prefetch_related(
            "lecciones_completadas"
        )
        filtros = self.request.query_params
        curso = id_o_none(filtros.get("curso"))
        usuario = id_o_none(filtros.get("usuario"))
        if curso is not None:
            consulta = consulta.filter(curso_id=curso)
        if usuario is not None:
            consulta = consulta.filter(user_id=usuario)
        if filtros.get("estado"):
            consulta = consulta.filter(estado=filtros["estado"])
        return consulta


class CompletarLeccionView(APIView):
    permission_classes = [PuedeAcceder]

    def post(self, request, leccion_id):
        try:
            inscripcion = services.completar_leccion(request.user, leccion_id)
        except DjangoValidationError as exc:
            raise _error_respuesta(exc)
        return Response(InscripcionSerializer(inscripcion, context={"request": request}).data)


class EvaluarCursoView(APIView):
    permission_classes = [PuedeAcceder]

    def post(self, request, curso_id):
        respuestas = request.data.get("respuestas") or {}
        if not isinstance(respuestas, dict):
            raise ValidationError({"respuestas": "Formato de respuestas no válido."})
        try:
            inscripcion, nota = services.evaluar_curso(request.user, curso_id, respuestas)
        except DjangoValidationError as exc:
            raise _error_respuesta(exc)
        return Response(
            {
                "inscripcion": InscripcionSerializer(inscripcion, context={"request": request}).data,
                "nota": nota,
                "aprobado": inscripcion.estado == InscripcionCurso.Estado.COMPLETADO,
            }
        )


class MisCertificadosView(generics.ListAPIView):
    serializer_class = CertificadoSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        return Certificado.objects.filter(user=self.request.user).select_related("curso")


class ResumenCapacitacionesView(APIView):
    permission_classes = [PuedeAcceder]

    def get(self, request):
        inscripciones = InscripcionCurso.objects.filter(user=request.user)
        return Response(
            {
                "cursos_disponibles": Curso.objects.filter(activo=True).count(),
                "inscripciones": inscripciones.count(),
                "en_curso": inscripciones.filter(estado=InscripcionCurso.Estado.EN_CURSO).count(),
                "completados": inscripciones.filter(estado=InscripcionCurso.Estado.COMPLETADO).count(),
                "certificados": Certificado.objects.filter(user=request.user, anulado=False).count(),
            }
        )
