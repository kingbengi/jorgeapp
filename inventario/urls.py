from django.urls import path

from inventario import views

app_name = "inventario"

urlpatterns = [
    path("categorias/", views.CategoriaCilindroListView.as_view(), name="categorias"),
    path("bodegas/", views.BodegaListCreateView.as_view(), name="bodegas"),
    path("bodegas/<int:pk>/", views.BodegaDetailView.as_view(), name="bodega-detalle"),
    path("inventarios/", views.InventarioDiarioListView.as_view(), name="inventarios"),
    path("inventario/", views.InventarioDelDiaView.as_view(), name="inventario-dia"),
    path("saldos/", views.SaldosBodegaView.as_view(), name="saldos"),
    path("conteos/", views.ConteoBodegaListCreateView.as_view(), name="conteos"),
    path("conteos/<int:pk>/", views.ConteoBodegaDetailView.as_view(), name="conteo-detalle"),
    path(
        "conteos/<int:conteo_id>/salidas/",
        views.ConteoSalidaCamionCreateView.as_view(),
        name="conteo-salidas",
    ),
    path(
        "salidas/<int:pk>/",
        views.SalidaCamionDeleteView.as_view(),
        name="salida-camion-detalle",
    ),
    path(
        "salidas/resumen/",
        views.ResumenSalidasCamionesView.as_view(),
        name="salidas-resumen",
    ),
    path("movimientos/", views.MovimientoListCreateView.as_view(), name="movimientos"),
    path(
        "movimientos/<int:movimiento_id>/validar/",
        views.MovimientoDetailView.as_view(),
        {"accion": "validar"},
        name="movimiento-validar",
    ),
    path(
        "movimientos/<int:movimiento_id>/editar/",
        views.MovimientoDetailView.as_view(),
        {"accion": "editar"},
        name="movimiento-editar",
    ),
    path(
        "movimientos/<int:movimiento_id>/eliminar/",
        views.MovimientoDetailView.as_view(),
        {"accion": "eliminar"},
        name="movimiento-eliminar",
    ),
    path(
        "jornadas/registro-rapido/",
        views.RegistroJornadaRapidaView.as_view(),
        name="jornada-registro-rapido",
    ),
    path("jornadas/cerrar/", views.JornadaCloseView.as_view(), name="jornada-cerrar"),
    path("ajustes/", views.SolicitudAjusteListView.as_view(), name="ajustes"),
    path(
        "ajustes/<int:solicitud_id>/resolver/",
        views.ResolverAjusteView.as_view(),
        name="ajuste-resolver",
    ),
    path(
        "movimientos/<int:movimiento_id>/solicitar-ajuste/",
        views.SolicitarAjusteView.as_view(),
        name="movimiento-solicitar-ajuste",
    ),
]
