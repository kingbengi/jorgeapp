from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve

from config.views import health, index
from pedidos.views import PedidoChatfuelView

urlpatterns = [
    path("", index, name="index"),
    path("health", health, name="health"),
    path("health/", health, name="health-slash"),
    path("admin/", admin.site.urls),
    path("api/auth/", include("users.auth_urls")),
    path("api/users/", include("users.urls")),
    path("api/gamificacion/", include("gamificacion.urls")),
    path("api/inventario/", include("inventario.urls")),
    path("api/flota/", include("flota.urls")),
    path("api/auditoria/", include("auditoria.urls")),
    path("api/estadisticas/", include("estadisticas.urls")),
    path("api/capacitaciones/", include("capacitaciones.urls")),
    # Chatfuel (POST) + panel administrativo (GET/PATCH...) en /api/pedidos/.
    # Ambas variantes a propósito: el bloque HTTP de Chatfuel suele apuntar
    # a "/api/pedidos" sin barra final, y un redirect en un POST puede
    # perder el cuerpo. La canónica para configurar es con barra final.
    path("api/pedidos/", include("pedidos.urls")),
    path(
        "api/pedidos",
        PedidoChatfuelView.as_view(),
        name="pedidos-crear-sin-barra",
    ),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
elif settings.SERVE_MEDIA_FILES:
    # Producción sin nginx: las fotos se sirven desde MEDIA_ROOT.
    urlpatterns += [
        re_path(
            r"^media/(?P<path>.*)$",
            serve,
            {"document_root": settings.MEDIA_ROOT},
        )
    ]
