from django.urls import path

from estadisticas import views

app_name = "estadisticas"

urlpatterns = [
    path("resumen/", views.ResumenEstadisticoView.as_view(), name="resumen"),
]
