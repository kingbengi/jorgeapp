from django.contrib import admin

from inventario.models import (
    Bodega,
    CategoriaCilindro,
    ConteoBodega,
    InventarioDiario,
    MovimientoInventario,
    SalidaCamion,
    SolicitudAjuste,
)


@admin.register(Bodega)
class BodegaAdmin(admin.ModelAdmin):
    list_display = ("nombre", "codigo", "activa", "creado_en")
    list_filter = ("activa",)
    search_fields = ("nombre", "codigo", "direccion")
    prepopulated_fields = {"codigo": ("nombre",)}
    readonly_fields = ("creado_en",)


@admin.register(CategoriaCilindro)
class CategoriaCilindroAdmin(admin.ModelAdmin):
    list_display = ("slug", "nombre", "orden", "activo")
    search_fields = ("slug", "nombre")


@admin.register(InventarioDiario)
class InventarioDiarioAdmin(admin.ModelAdmin):
    list_display = ("fecha", "usuario", "estado", "finales", "saldos", "cerrado_en")
    list_filter = ("estado", "fecha")
    search_fields = ("fecha",)
    readonly_fields = ("finales", "saldos", "cerrado_en")


@admin.register(MovimientoInventario)
class MovimientoInventarioAdmin(admin.ModelAdmin):
    list_display = (
        "fecha",
        "fecha_hora",
        "tipo",
        "categoria",
        "bodega",
        "cantidad",
        "estado",
        "recuperacion",
        "estado_recuperacion",
        "usuario",
        "motivo",
        "validado",
        "es_inicial",
    )
    list_filter = ("tipo", "estado", "estado_recuperacion", "fecha", "categoria", "bodega", "validado", "es_inicial")
    search_fields = ("categoria__nombre", "categoria__slug", "motivo", "observaciones")


@admin.register(SalidaCamion)
class SalidaCamionAdmin(admin.ModelAdmin):
    list_display = ("conteo", "camion", "cantidad", "hora", "registrado_en")
    list_filter = ("hora",)
    search_fields = ("camion__patente",)


@admin.register(ConteoBodega)
class ConteoBodegaAdmin(admin.ModelAdmin):
    list_display = (
        "fecha", "categoria", "salidas_manana", "en_bodega", "cambios",
        "pallets", "camiones_local", "total", "usuario", "registrado_en",
    )
    list_filter = ("fecha",)
    search_fields = ("fecha", "observaciones")
    readonly_fields = ("registrado_en", "total")


@admin.register(SolicitudAjuste)
class SolicitudAjusteAdmin(admin.ModelAdmin):
    list_display = ("movimiento", "solicitante", "estado", "fecha_solicitud", "resuelta_por")
    list_filter = ("estado",)
    readonly_fields = ("fecha_solicitud", "fecha_resolucion")
