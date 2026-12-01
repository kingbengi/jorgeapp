from rest_framework.permissions import BasePermission

from users.services import (
    es_administrador,
    es_usuario_gustavo,
    puede_validar_movimiento,
)


class PuedeAcceder(BasePermission):
    """Usuario autenticado y sin cambio de contraseña temporal pendiente.

    Reemplaza a ``IsAuthenticated`` en los endpoints operativos: una cuenta
    recién creada solo puede consultar ``/api/auth/me/`` y cambiar su clave.
    """

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and not getattr(user, "debe_cambiar_password", False)
        )


class IsAdministrador(PuedeAcceder):
    """Permiso para usuarios con rol de administrador."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return es_administrador(request.user)


class IsBodeguero(PuedeAcceder):
    """Permiso para operarios (bodeguero) autenticados."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return bool(request.user.user_roles.all())


class EsGustavo(PuedeAcceder):
    """Sólo la cuenta de Gustavo puede administrar el personal y su asistencia.

    El cargo jerárquico no otorga este permiso: se comprueba la identidad de
    la cuenta, de modo que un ascenso no habilita automáticamente el módulo.
    """

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return es_usuario_gustavo(request.user)


class PuedeGestionarFotosCamion(PuedeAcceder):
    """Administradores y Gustavo pueden cargar o quitar fotos de camiones.

    Está pensado para el endpoint exclusivo de imágenes: no habilita el CRUD
    completo de la flota (altas, cambios de estado ni eliminación).
    """

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return es_administrador(request.user) or es_usuario_gustavo(request.user)


class PuedeValidarMovimiento(PuedeAcceder):
    """Autoriza la validación en el objeto (nunca el propio movimiento)."""

    def has_object_permission(self, request, view, movimiento):
        return puede_validar_movimiento(request.user, movimiento)
