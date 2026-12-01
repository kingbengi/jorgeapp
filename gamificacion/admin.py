from django.contrib import admin

from gamificacion.models import EventoGamificacion, Insignia, Misión, NivelConfig, UsuarioInsignia


@admin.register(NivelConfig)
class NivelConfigAdmin(admin.ModelAdmin):
    list_display = ("nivel", "titulo", "xp_minimo")


@admin.register(Misión)
class MisiónAdmin(admin.ModelAdmin):
    list_display = ("clave", "titulo", "frecuencia", "metrica", "objetivo", "recompensa_xp", "recompensa_monedas", "activa", "usuario")
    list_filter = ("frecuencia", "activa", "usuario")


@admin.register(Insignia)
class InsigniaAdmin(admin.ModelAdmin):
    list_display = ("clave", "titulo", "icono", "criterio")


@admin.register(EventoGamificacion)
class EventoGamificacionAdmin(admin.ModelAdmin):
    list_display = ("user", "tipo", "puntos", "origen_tipo", "origen_id", "periodo", "fecha")
    list_filter = ("tipo", "user")


@admin.register(UsuarioInsignia)
class UsuarioInsigniaAdmin(admin.ModelAdmin):
    list_display = ("user", "insignia", "fecha_concesion", "motivo")
    list_filter = ("insignia",)
