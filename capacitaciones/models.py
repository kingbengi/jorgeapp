import uuid

from django.conf import settings
from django.db import models


def generar_codigo_certificado():
    return uuid.uuid4().hex[:12].upper()


class Curso(models.Model):
    class Categoria(models.TextChoices):
        SEGURIDAD = "SEGURIDAD", "Seguridad"
        OPERACION = "OPERACION", "Operación"
        MECANICA = "MECANICA", "Mecánica"
        OTROS = "OTROS", "Otros"

    titulo = models.CharField(max_length=160)
    descripcion = models.TextField(blank=True)
    categoria = models.CharField(max_length=20, choices=Categoria.choices, default=Categoria.OTROS)
    nivel_requerido = models.PositiveIntegerField(null=True, blank=True)
    duracion_estimada = models.PositiveIntegerField(default=0, help_text="Minutos estimados")
    nota_minima = models.PositiveSmallIntegerField(default=60)
    activo = models.BooleanField(default=True)
    recompensa_xp = models.PositiveIntegerField(default=10)
    recompensa_pjg = models.PositiveIntegerField(default=2)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["categoria", "titulo"]

    def __str__(self):
        return self.titulo


class Leccion(models.Model):
    curso = models.ForeignKey(Curso, on_delete=models.CASCADE, related_name="lecciones")
    titulo = models.CharField(max_length=160)
    contenido = models.TextField(blank=True)
    url = models.URLField(blank=True)
    orden = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["orden", "id"]

    def __str__(self):
        return f"{self.curso.titulo} - {self.titulo}"


class Pregunta(models.Model):
    curso = models.ForeignKey(Curso, on_delete=models.CASCADE, related_name="preguntas")
    enunciado = models.CharField(max_length=255)
    opciones = models.JSONField(default=list, help_text='Ejemplo: ["A) Sí", "B) No"]')
    respuesta_correcta = models.CharField(max_length=10, help_text="Letra de la opción correcta")
    orden = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["orden", "id"]

    def __str__(self):
        return self.enunciado


class InscripcionCurso(models.Model):
    class Estado(models.TextChoices):
        EN_CURSO = "EN_CURSO", "En curso"
        COMPLETADO = "COMPLETADO", "Completado"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="inscripciones_cursos",
    )
    curso = models.ForeignKey(Curso, on_delete=models.CASCADE, related_name="inscripciones")
    lecciones_completadas = models.ManyToManyField(Leccion, blank=True, related_name="inscripciones")
    progreso = models.PositiveSmallIntegerField(default=0)
    estado = models.CharField(max_length=20, choices=Estado.choices, default=Estado.EN_CURSO)
    nota = models.PositiveSmallIntegerField(null=True, blank=True)
    intentos = models.PositiveSmallIntegerField(default=0)
    fecha_inicio = models.DateTimeField(auto_now_add=True)
    fecha_finalizacion = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ("user", "curso")
        ordering = ["-fecha_inicio"]

    def __str__(self):
        return f"{self.user} - {self.curso}"


class Certificado(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="certificados",
    )
    curso = models.ForeignKey(Curso, on_delete=models.CASCADE, related_name="certificados")
    codigo = models.CharField(max_length=20, unique=True, default=generar_codigo_certificado)
    nota = models.PositiveSmallIntegerField(null=True, blank=True)
    fecha_emision = models.DateTimeField(auto_now_add=True)
    anulado = models.BooleanField(default=False)
    motivo_anulacion = models.TextField(blank=True)

    class Meta:
        unique_together = ("user", "curso")
        ordering = ["-fecha_emision"]

    def __str__(self):
        return f"{self.codigo} - {self.curso}"
