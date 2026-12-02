from django.urls import path

from rest_framework import throttling
from rest_framework_simplejwt.views import TokenRefreshView

from users import views


class TokenRefreshLimitado(TokenRefreshView):
    """Evita renovaciones ilimitadas desde la misma IP."""

    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "refresh"

app_name = "auth"

urlpatterns = [
    path("token/", views.LoginView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshLimitado.as_view(), name="token_refresh"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path("password/", views.CambiarPasswordView.as_view(), name="cambiar_password"),
    path(
        "password-reset/",
        views.SolicitarResetPasswordView.as_view(),
        name="solicitar_reset_password",
    ),
    path(
        "password-reset/confirm/",
        views.ConfirmarResetPasswordView.as_view(),
        name="confirmar_reset_password",
    ),
    path("me/", views.MeView.as_view(), name="me"),
]
