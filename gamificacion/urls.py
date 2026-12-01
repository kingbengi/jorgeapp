from django.urls import path

from gamificacion import views

app_name = "gamificacion"

urlpatterns = [
    path("misiones/", views.MisionesView.as_view(), name="misiones"),
    path("insignias/", views.InsigniasView.as_view(), name="insignias"),
    path("insignias/conseguidas/", views.InsigniasConseguidasView.as_view(), name="insignias-conseguidas"),
    path("eventos/", views.EventosGamificacionView.as_view(), name="eventos"),
    path(
        "movimientos/<int:movimiento_id>/validar/",
        views.ValidarMovimientoView.as_view(),
        name="validar-movimiento",
    ),
    path("perfil/", views.PerfilGamificacionView.as_view(), name="perfil"),
]
