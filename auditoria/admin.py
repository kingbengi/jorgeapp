from django.contrib import admin

from auditoria.models import AuditoriaLog


@admin.register(AuditoriaLog)
class AuditoriaLogAdmin(admin.ModelAdmin):
    list_display = ("fecha", "usuario", "accion", "entidad", "entidad_id", "resultado")
    list_filter = ("accion", "entidad", "resultado")
    search_fields = ("usuario__email", "accion", "entidad")
    date_hierarchy = "fecha"
