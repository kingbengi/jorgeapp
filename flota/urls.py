from django.urls import path

from flota import views

app_name = "flota"

urlpatterns = [
    path("camiones/", views.CamionListCreateView.as_view(), name="camiones"),
    path("camiones/<int:pk>/", views.CamionDetailView.as_view(), name="camion-detalle"),
    path(
        "camiones/<int:pk>/ubicacion/",
        views.CamionUbicacionView.as_view(),
        name="camion-ubicacion",
    ),
    path(
        "camiones/<int:pk>/foto/",
        views.CamionFotoUpdateView.as_view(),
        name="camion-foto-actualizar",
    ),
    path(
        "camiones/<int:pk>/foto/eliminar/",
        views.CamionFotoDeleteView.as_view(),
        name="camion-foto-eliminar",
    ),
]
