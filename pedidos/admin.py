from django.contrib import admin

from pedidos.models import Pedido


@admin.register(Pedido)
class PedidoAdmin(admin.ModelAdmin):
    list_display = ("id", "nombre", "telefono", "producto", "cantidad", "estado", "creado_en")
    list_filter = ("origen", "estado")
    search_fields = ("nombre", "telefono", "producto", "external_id")
    ordering = ("-creado_en",)
    readonly_fields = ("creado_en", "actualizado_en")
