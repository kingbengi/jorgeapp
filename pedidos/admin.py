from django.contrib import admin

from pedidos.models import Cliente, IntegracionEvento, Pedido, PedidoLinea


@admin.register(Cliente)
class ClienteAdmin(admin.ModelAdmin):
    list_display = ("nombre", "telefono", "correo", "comuna", "medio_pago", "activo", "fecha_registro")
    list_filter = ("activo", "comuna", "medio_pago")
    search_fields = ("nombre", "telefono", "correo", "direccion")
    readonly_fields = ("fecha_registro",)


@admin.register(Pedido)
class PedidoAdmin(admin.ModelAdmin):
    list_display = (
        "pedido_id",
        "nombre",
        "telefono",
        "comuna",
        "medio_pago",
        "producto",
        "cantidad",
        "total",
        "repartidor",
        "estado",
        "creado_en",
    )
    list_filter = ("estado", "comuna", "medio_pago", "repartidor", "origen", "fecha", "creado_en")
    search_fields = ("pedido_id", "nombre", "telefono", "direccion", "comuna", "producto")
    readonly_fields = ("pedido_id", "creado_en", "actualizado_en", "datos")


@admin.register(PedidoLinea)
class PedidoLineaAdmin(admin.ModelAdmin):
    list_display = ("pedido", "formato", "formato_kg", "cantidad", "categoria")
    search_fields = ("pedido__pedido_id", "formato")


@admin.register(IntegracionEvento)
class IntegracionEventoAdmin(admin.ModelAdmin):
    list_display = ("integracion", "tipo", "nivel", "exito", "status_code", "creado_en")
    list_filter = ("integracion", "tipo", "nivel", "exito", "creado_en")
    readonly_fields = ("creado_en", "mensaje")
