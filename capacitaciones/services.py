from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from auditoria.services import registrar_auditoria
from capacitaciones.models import Certificado, Curso, InscripcionCurso, Leccion, Pregunta
from gamificacion.models import EventoGamificacion
from gamificacion.services import evaluar_insignias, otorgar_xp

ORIGEN_GAMIFICACION = "CAPACITACION"


def _nivel_usuario(user):
    perfil = getattr(user, "worker_profile", None)
    return int(perfil.nivel) if perfil else 1


def _progreso(inscripcion):
    total = inscripcion.curso.lecciones.count()
    if total == 0:
        return 100
    completadas = inscripcion.lecciones_completadas.count()
    return min(100, round(completadas * 100 / total))


def _ya_recompensado(user, curso_id):
    return EventoGamificacion.objects.filter(
        user=user,
        origen_tipo=ORIGEN_GAMIFICACION,
        origen_id=int(curso_id),
    ).exists()


@transaction.atomic
def inscribir(user, curso_id):
    """Inscribe al usuario en un curso activo. Idempotente por (usuario, curso)."""
    curso = get_object_or_404(Curso, pk=curso_id)
    if not curso.activo:
        raise ValidationError({"curso": "El curso no está disponible."})
    if curso.nivel_requerido and _nivel_usuario(user) < curso.nivel_requerido:
        raise ValidationError({"curso": "No cumples el nivel requerido para este curso."})

    try:
        inscripcion, creada = InscripcionCurso.objects.get_or_create(
            user=user,
            curso=curso,
            defaults={"progreso": 100 if not curso.lecciones.exists() else 0},
        )
    except IntegrityError:
        inscripcion = InscripcionCurso.objects.get(user=user, curso=curso)
        creada = False
    if creada and inscripcion.progreso == 100 and not curso.preguntas.exists():
        finalizar(inscripcion, user, nota=100)
        inscripcion.refresh_from_db()
    return inscripcion, creada


@transaction.atomic
def completar_leccion(user, leccion_id):
    """Marca una lección como completada y avanza el progreso de la inscripción."""
    leccion = get_object_or_404(Leccion.objects.select_related("curso"), pk=leccion_id)
    try:
        inscripcion = InscripcionCurso.objects.select_for_update().get(
            user=user, curso=leccion.curso
        )
    except InscripcionCurso.DoesNotExist:
        raise ValidationError({"curso": "Debes inscribirte en el curso antes de completar lecciones."})

    if inscripcion.estado == InscripcionCurso.Estado.COMPLETADO:
        return inscripcion

    inscripcion.lecciones_completadas.add(leccion)
    inscripcion.progreso = _progreso(inscripcion)
    if inscripcion.progreso == 100 and not leccion.curso.preguntas.exists():
        finalizar(inscripcion, user, nota=100)
    else:
        inscripcion.save(update_fields=["progreso"])
    return inscripcion


@transaction.atomic
def evaluar_curso(user, curso_id, respuestas):
    """Evalúa el curso; aprueba y finaliza cuando la nota alcanza el mínimo configurado."""
    curso = get_object_or_404(Curso.objects.prefetch_related("preguntas"), pk=curso_id)
    preguntas = list(curso.preguntas.all())
    if not preguntas:
        raise ValidationError({"respuestas": "Este curso no tiene evaluación configurada."})

    try:
        inscripcion = InscripcionCurso.objects.select_for_update().get(user=user, curso=curso)
    except InscripcionCurso.DoesNotExist:
        raise ValidationError({"curso": "Debes inscribirte en el curso antes de evaluar."})
    if inscripcion.estado == InscripcionCurso.Estado.COMPLETADO:
        return inscripcion, int(inscripcion.nota or 0)

    if _progreso(inscripcion) < 100:
        raise ValidationError({"respuestas": "Debes completar todas las lecciones antes de evaluar."})

    correctas = 0
    for pregunta in preguntas:
        valor = respuestas.get(str(pregunta.pk), respuestas.get(pregunta.pk, "")) if isinstance(respuestas, dict) else ""
        if str(valor or "").strip().upper() == str(pregunta.respuesta_correcta or "").strip().upper():
            correctas += 1

    nota = round(correctas * 100 / len(preguntas))
    inscripcion.intentos += 1
    inscripcion.nota = nota
    if nota >= int(curso.nota_minima or 0):
        finalizar(inscripcion, user, nota=nota)
    else:
        inscripcion.save(update_fields=["nota", "intentos"])
    return inscripcion, nota


@transaction.atomic
def finalizar(inscripcion, user, nota):
    """Completa la inscripción, otorga recompensas una sola vez y emite certificado."""
    if inscripcion.estado == InscripcionCurso.Estado.COMPLETADO:
        return inscripcion

    curso = inscripcion.curso
    if not _ya_recompensado(user, curso.pk):
        otorgar_xp(
            user,
            curso.recompensa_xp,
            origen_tipo=ORIGEN_GAMIFICACION,
            origen_id=curso.pk,
            periodo=timezone.localdate().isoformat(),
            monedas=curso.recompensa_pjg,
        )
        evaluar_insignias(user)

    inscripcion.estado = InscripcionCurso.Estado.COMPLETADO
    inscripcion.progreso = 100
    inscripcion.nota = nota
    inscripcion.fecha_finalizacion = timezone.now()
    inscripcion.save(
        update_fields=["estado", "progreso", "nota", "fecha_finalizacion"]
    )

    Certificado.objects.get_or_create(
        user=user,
        curso=curso,
        defaults={"nota": nota},
    )
    registrar_auditoria(
        usuario=user,
        accion="COMPLETAR_CURSO",
        entidad="CURSO",
        entidad_id=curso.pk,
        detalle={
            "curso": curso.titulo,
            "nota": nota,
            "xp": int(curso.recompensa_xp),
            "pjg": int(curso.recompensa_pjg),
        },
    )
    return inscripcion
