from django.urls import path

from pedidos import views

app_name = "pedidos"

# La ruta canónica es "/api/pedidos/" (config/urls.py incluye este módulo
# también con barra final). Se acepta sin barra porque el bloque HTTP de
# Chatfuel suele configurarse así y un redirect 301/302 en un POST puede
# perder el cuerpo o no ser seguido por el cliente.
urlpatterns = [
    path("", views.PedidoChatfuelView.as_view(), name="pedidos-crear"),
]
