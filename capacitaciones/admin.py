from django.contrib import admin

from capacitaciones.models import Certificado, Curso, InscripcionCurso, Leccion, Pregunta


@admin.register(Curso)
class CursoAdmin(admin.ModelAdmin):
    list_display = ("titulo", "categoria", "activo", "nivel_requerido", "recompensa_xp", "recompensa_pjg")
    list_filter = ("categoria", "activo")
    search_fields = ("titulo", "descripcion")


@admin.register(Leccion)
class LeccionAdmin(admin.ModelAdmin):
    list_display = ("curso", "titulo", "orden")
    list_filter = ("curso",)
    search_fields = ("titulo", "contenido")


@admin.register(Pregunta)
class PreguntaAdmin(admin.ModelAdmin):
    list_display = ("curso", "enunciado", "respuesta_correcta", "orden")
    list_filter = ("curso",)


@admin.register(InscripcionCurso)
class InscripcionAdmin(admin.ModelAdmin):
    list_display = ("user", "curso", "estado", "progreso", "nota", "fecha_finalizacion")
    list_filter = ("estado", "curso")
    search_fields = ("user__email", "curso__titulo")


@admin.register(Certificado)
class CertificadoAdmin(admin.ModelAdmin):
    list_display = ("codigo", "user", "curso", "fecha_emision", "anulado")
    list_filter = ("anulado",)
    search_fields = ("codigo", "user__email", "curso__titulo")
