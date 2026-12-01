from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend


class EmailBackend(ModelBackend):
    """Autentica por correo electrónico sin distinguir mayúsculas/minúsculas."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        UserModel = get_user_model()
        if username is None:
            username = kwargs.get(UserModel.USERNAME_FIELD)
        if not username or not password:
            return None

        # La constraint de email distingue mayúsculas, Pero el login no.
        # Si existen dos cuentas que solo difieren en caso, evitar
        # MultipleObjectsReturned (500) y rechazar el acceso con seguridad.
        usuarios = list(UserModel._default_manager.filter(email__iexact=username))
        if len(usuarios) != 1:
            return None
        user = usuarios[0]

        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
