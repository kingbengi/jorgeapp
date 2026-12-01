from django.urls import path

from users import views

app_name = "users"

urlpatterns = [
    path("me/", views.MeView.as_view(), name="me"),
    path("", views.UserListView.as_view(), name="user-list"),
    path("<int:pk>/", views.UserDetailView.as_view(), name="user-detail"),
    path("perfiles/", views.WorkerProfileListView.as_view(), name="worker-profile-list"),
    path("cargos/", views.HistorialCargoListView.as_view(), name="historial-cargo-list"),
    path("cargos/promover/", views.PromocionView.as_view(), name="promover-cargo"),
    path("elegibilidad/", views.ElegibilidadView.as_view(), name="elegibilidad"),
    path("asistencia/", views.AsistenciaDiariaView.as_view(), name="asistencia-diaria"),
    # Gestión de asistencia del personal: sólo la cuenta de Gustavo.
    path(
        "asistencia/usuarios/",
        views.UsuariosParaAsistenciaView.as_view(),
        name="asistencia-usuarios",
    ),
    path(
        "asistencia/personal/",
        views.PersonalAsistenciaListView.as_view(),
        name="asistencia-personal",
    ),
    path(
        "asistencia/personal/dia/",
        views.AsistenciaPersonalDiaView.as_view(),
        name="asistencia-personal-dia",
    ),
    path(
        "asistencia/personal/historial/",
        views.AsistenciaPersonalHistorialView.as_view(),
        name="asistencia-personal-historial",
    ),
    path(
        "asistencia/personal/<int:pk>/",
        views.PersonalAsistenciaDetailView.as_view(),
        name="asistencia-personal-detalle",
    ),
    path("roles/", views.AsignarRolView.as_view(), name="asignar-rol"),
]
