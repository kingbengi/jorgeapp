from django.urls import path, re_path

from pedidos import views

app_name = "pedidos"

urlpatterns = [
    path("", views.PedidoListCreateView.as_view(), name="pedidos"),
    path("admin/", views.PedidoCreateView.as_view(), name="pedido-crear-admin"),
    path(
        "integraciones/chatfuel/",
        views.IntegracionesChatfuelView.as_view(),
        name="integraciones-chatfuel",
    ),
    path(
        "integraciones/chatfuel/probar/",
        views.IntegracionesChatfuelProbarView.as_view(),
        name="integraciones-chatfuel-probar",
    ),
    re_path(
        r"^(?P<pk>\d+)/$",
        views.PedidoDetailView.as_view(),
        name="pedido-detalle",
    ),
    re_path(
        r"^(?P<pedido_id>JG-\d{6})/$",
        views.PedidoDetailView.as_view(),
        name="pedido-detalle-id",
    ),
    re_path(
        r"^(?P<pedido_id>JG-\d{6})/ubicar/$",
        views.PedidoUbicarView.as_view(),
        name="pedido-ubicar",
    ),
]
