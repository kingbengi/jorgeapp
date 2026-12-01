from django.contrib import admin

from flota.models import Camion


@admin.register(Camion)
class CamionAdmin(admin.ModelAdmin):
    list_display = ("patente", "estado", "motivo", "activo", "actualizado_en")
    list_filter = ("estado", "activo")
    search_fields = ("patente", "motivo", "observaciones")
    ordering = ("patente",)
    readonly_fields = ("creado_en", "actualizado_en")
