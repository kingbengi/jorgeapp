import logging
from datetime import date

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import generics, status, throttling
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from config.params import id_o_none
from users import services_asistencia, services_cargos
from users.emailing import ErrorEnvioCorreo, enviar_correo
from users.models import AsistenciaDiaria, HistorialCargo, PersonalAsistencia, User, WorkerProfile
from users.permissions import EsGustavo, IsAdministrador, PuedeAcceder
from users.serializers import (
    AsignarRolSerializer,
    AsistenciaDiariaSerializer,
    AsistenciaPersonalCrearSerializer,
    AsistenciaPersonalSerializer,
    CambiarPasswordSerializer,
    ConfirmarResetPasswordSerializer,
    CustomTokenObtainPairSerializer,
    HistorialCargoSerializer,
    MeUpdateSerializer,
    PersonalAsistenciaAltaSerializer,
    PersonalAsistenciaSerializer,
    PromocionSerializer,
    SolicitarResetPasswordSerializer,
    UserAdminCreateSerializer,
    UserAdminUpdateSerializer,
    UserSerializer,
    UsuarioAsistenciaSerializer,
    WorkerProfileSerializer,
)

logger = logging.getLogger(__name__)


class LoginView(TokenObtainPairView):
    """Login con JWT que devuelve también los datos básicos del usuario."""

    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "login"


class LogoutView(generics.GenericAPIView):
    """Cierra la sesión invalidando el token de actualización enviado."""

    permission_classes = [AllowAny]
    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "logout"

    def post(self, request):
        refresh = request.data.get("refresh")
        if not refresh:
            return Response(
                {"detail": "Se requiere el token de actualización."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            RefreshToken(refresh).blacklist()
        except TokenError:
            return Response(
                {"detail": "El token de actualización no es válido."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"detail": "Sesión cerrada correctamente."})


class CambiarPasswordView(generics.GenericAPIView):
    """Permite al usuario autenticado cambiar su contraseña."""

    serializer_class = CambiarPasswordSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "password"

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Contraseña actualizada. Inicia sesión nuevamente."})


class SolicitarResetPasswordView(generics.GenericAPIView):
    """Envía por correo un enlace para restablecer la contraseña."""

    serializer_class = SolicitarResetPasswordSerializer
    permission_classes = [AllowAny]
    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip()
        user = User.objects.filter(email__iexact=email, is_active=True).first()

        # La respuesta es siempre la misma para no revelar qué correos existen.
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            base = (
                settings.APP_BASE_URL or request.build_absolute_uri("/")
            ).rstrip("/")
            enlace = f"{base}/?reset_uid={uid}&reset_token={token}"
            minutos = max(1, settings.PASSWORD_RESET_TIMEOUT // 60)
            saludo = user.nombre or user.email
            texto = (
                f"Hola {saludo}:\n\n"
                "Recibimos una solicitud para restablecer la contraseña de tu "
                "cuenta en JorgeGas.\n\n"
                "Abre este enlace para crear una nueva contraseña "
                f"(válido por {minutos} minutos):\n"
                f"{enlace}\n\n"
                "Si no solicitaste este cambio, ignora este mensaje: tu "
                "contraseña actual seguirá funcionando.\n\n"
                "JorgeGas · Sistema de Gestión"
            )
            try:
                enviar_correo(
                    user.email,
                    "Restablece tu contraseña · JorgeGas",
                    texto,
                )
            except ErrorEnvioCorreo:
                logger.exception(
                    "No se pudo enviar el correo de restablecimiento a %s",
                    user.email,
                )

        return Response(
            {
                "detail": (
                    "Si el correo está registrado, recibirás un enlace para "
                    "restablecer tu contraseña."
                )
            }
        )


class ConfirmarResetPasswordView(generics.GenericAPIView):
    """Cambia la contraseña usando el uid y token del enlace enviado."""

    serializer_class = ConfirmarResetPasswordSerializer
    permission_classes = [AllowAny]
    throttle_classes = [throttling.ScopedRateThrottle]
    throttle_scope = "password_reset_confirm"

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            {"detail": "Contraseña actualizada. Ya puedes iniciar sesión."}
        )


class MeView(generics.RetrieveUpdateAPIView):
    """Perfil del usuario autenticado. Permite completar datos de bienvenida."""

    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user

    def get_serializer_class(self):
        if self.request.method in ("PUT", "PATCH", "POST"):
            return MeUpdateSerializer
        return UserSerializer

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        recompensa = {"otorgado": False}
        try:
            from gamificacion.services import registrar_bienvenida_completada

            recompensa = registrar_bienvenida_completada(request.user)
        except Exception:
            # La recompensa no debe impedir guardar el perfil.
            recompensa = {"otorgado": False, "motivo": "error"}

        if "foto" in request.data and request.user.foto:
            try:
                from gamificacion.services import registrar_foto_perfil

                registrar_foto_perfil(request.user)
            except Exception:
                # La misión no debe impedir guardar la foto.
                pass

        data = UserSerializer(request.user, context=self.get_serializer_context()).data
        data["recompensa_bienvenida"] = recompensa
        return Response(data)

    def post(self, request, *args, **kwargs):
        return self.partial_update(request, *args, **kwargs)


class UserListView(generics.ListCreateAPIView):
    """Listado y creación de usuarios (requiere rol ADMINISTRADOR)."""

    permission_classes = [IsAdministrador]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return UserAdminCreateSerializer
        return UserSerializer

    def get_queryset(self):
        return User.objects.all().order_by("id")

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class UserDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Detalle, edición y eliminación de usuarios (requiere rol ADMINISTRADOR)."""

    permission_classes = [IsAdministrador]
    queryset = User.objects.all()

    def get_serializer_class(self):
        if self.request.method in ("PUT", "PATCH"):
            return UserAdminUpdateSerializer
        return UserSerializer

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance == request.user:
            return Response(
                {"detail": "No puedes eliminar tu propia cuenta."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            self.perform_destroy(instance)
        except Exception as exc:
            return Response(
                {"detail": f"No se pudo eliminar el usuario: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkerProfileListView(generics.ListAPIView):
    """Listado de perfiles de trabajadores (requiere rol ADMINISTRADOR)."""

    serializer_class = WorkerProfileSerializer
    permission_classes = [IsAdministrador]

    def get_queryset(self):
        return WorkerProfile.objects.select_related("user").all()


def _error_validacion(exc):
    detalle = getattr(exc, "message_dict", None) or {"detalle": "; ".join(exc.messages)}
    return Response(detalle, status=status.HTTP_400_BAD_REQUEST)


def _parse_fecha(valor, nombre="fecha"):
    """Convierte YYYY-MM-DD o devuelve None; fecha inválida responde 400."""
    if not valor:
        return None
    try:
        return date.fromisoformat(str(valor))
    except (TypeError, ValueError):
        raise ValidationError({nombre: "Use el formato YYYY-MM-DD."})


class HistorialCargoListView(generics.ListAPIView):
    """Historial de cargos: el usuario ve el suyo; el administrador ve todo."""

    serializer_class = HistorialCargoSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        queryset = HistorialCargo.objects.select_related("usuario", "administrador").all()
        if not IsAdministrador().has_permission(self.request, self):
            queryset = queryset.filter(usuario=self.request.user)
        usuario_id = id_o_none(self.request.query_params.get("usuario"))
        if usuario_id is not None:
            queryset = queryset.filter(usuario_id=usuario_id)
        return queryset.order_by("-fecha")


class ElegibilidadView(generics.GenericAPIView):
    """Indicadores informativos de elegibilidad (no otorgan permisos)."""

    permission_classes = [PuedeAcceder]

    def get(self, request):
        usuario = request.user
        usuario_id = id_o_none(request.query_params.get("usuario"))
        if usuario_id is not None:
            if not IsAdministrador().has_permission(request, self):
                return Response(
                    {"detalle": "Solo un administrador puede consultar otros usuarios."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            usuario = get_object_or_404(User, pk=usuario_id)
        return Response(services_cargos.indicadores_elegibilidad(usuario))


class AsistenciaDiariaView(generics.ListCreateAPIView):
    """Reporte de asistencia del día: el trabajador envía el suyo."""

    serializer_class = AsistenciaDiariaSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        queryset = AsistenciaDiaria.objects.select_related("user").all()
        if not IsAdministrador().has_permission(self.request, self):
            queryset = queryset.filter(user=self.request.user)
        usuario_id = id_o_none(self.request.query_params.get("usuario"))
        if usuario_id is not None:
            if not IsAdministrador().has_permission(self.request, self):
                return AsistenciaDiaria.objects.none()
            queryset = queryset.filter(user_id=usuario_id)
        return queryset.order_by("-fecha", "-registrado_en")

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        asistencia, creada = services_asistencia.registrar_asistencia_diaria(
            usuario=request.user,
            fecha=datos["fecha"],
            estado=datos["estado"],
            observaciones=datos.get("observaciones", ""),
        )
        return Response(
            self.get_serializer(asistencia).data,
            status=status.HTTP_201_CREATED if creada else status.HTTP_200_OK,
        )


class UsuariosParaAsistenciaView(generics.ListAPIView):
    """Usuarios existentes que Gustavo puede agregar a su personal."""

    serializer_class = UsuarioAsistenciaSerializer
    permission_classes = [EsGustavo]

    def get_queryset(self):
        from users.services import buscar_usuario_gustavo

        gustavo = buscar_usuario_gustavo()
        queryset = User.objects.filter(is_active=True).select_related("worker_profile")
        if gustavo:
            queryset = queryset.exclude(pk=gustavo.pk)
        return queryset.order_by("nombre", "email")


class PersonalAsistenciaListView(generics.GenericAPIView):
    """Personal de Gustavo. ``?fecha=`` incluye la asistencia de ese día."""

    permission_classes = [EsGustavo]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return PersonalAsistenciaAltaSerializer
        return PersonalAsistenciaSerializer

    def get(self, request):
        fecha = _parse_fecha(request.query_params.get("fecha"))
        personal = list(
            PersonalAsistencia.objects.filter(activo=True)
            .select_related("usuario", "usuario__worker_profile")
        )
        registros = {}
        if fecha and personal:
            registros = {
                registro.user_id: registro
                for registro in AsistenciaDiaria.objects.filter(
                    fecha=fecha, user_id__in=[item.usuario_id for item in personal]
                ).select_related("registrado_por", "user__worker_profile")
            }
        for item in personal:
            item.asistencia = registros.get(item.usuario_id)
        return Response(self.get_serializer(personal, many=True).data)

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            personal, _ = services_asistencia.agregar_personal(
                usuario=serializer.validated_data["usuario"],
                agregado_por=request.user,
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        personal.asistencia = None
        return Response(
            PersonalAsistenciaSerializer(personal).data,
            status=status.HTTP_201_CREATED,
        )


class PersonalAsistenciaDetailView(generics.DestroyAPIView):
    """Da de baja a un trabajador sin borrar su historial de asistencia."""

    permission_classes = [EsGustavo]
    queryset = PersonalAsistencia.objects.all()

    def destroy(self, request, *args, **kwargs):
        personal = self.get_object()
        try:
            services_asistencia.dar_de_baja_personal(
                personal=personal, registrado_por=request.user
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AsistenciaPersonalDiaView(generics.GenericAPIView):
    """Asistencia diaria del personal: se consulta y se marca en un solo lugar."""

    permission_classes = [EsGustavo]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return AsistenciaPersonalCrearSerializer
        return PersonalAsistenciaSerializer

    def get(self, request):
        fecha = _parse_fecha(request.query_params.get("fecha")) or timezone.localdate()
        personal = list(
            PersonalAsistencia.objects.filter(activo=True)
            .select_related("usuario", "usuario__worker_profile")
        )
        ids = [item.usuario_id for item in personal]
        registros = {}
        if ids:
            registros = {
                registro.user_id: registro
                for registro in AsistenciaDiaria.objects.filter(fecha=fecha, user_id__in=ids)
                .select_related("registrado_por", "user__worker_profile")
            }
        resumen = {
            opcion: 0 for opcion in AsistenciaDiaria.Estado.values
        }
        resumen["SIN_REGISTRO"] = 0
        elementos = []
        for item in personal:
            registro = registros.get(item.usuario_id)
            item.asistencia = registro
            clave = registro.estado if registro else "SIN_REGISTRO"
            resumen[clave] = resumen.get(clave, 0) + 1
            elementos.append(PersonalAsistenciaSerializer(item).data)
        return Response({"fecha": str(fecha), "personal": elementos, "resumen": resumen})

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        try:
            asistencia, creada = services_asistencia.registrar_asistencia_diaria(
                usuario=datos["usuario"],
                fecha=datos["fecha"],
                estado=datos["estado"],
                observaciones=datos.get("observaciones", ""),
                registrado_por=request.user,
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(
            AsistenciaPersonalSerializer(asistencia).data,
            status=status.HTTP_201_CREATED if creada else status.HTTP_200_OK,
        )


class AsistenciaPersonalHistorialView(generics.ListAPIView):
    """Historial de asistencia del personal administrado por Gustavo."""

    serializer_class = AsistenciaPersonalSerializer
    permission_classes = [EsGustavo]

    def get_queryset(self):
        desde = _parse_fecha(self.request.query_params.get("desde"), "desde")
        hasta = _parse_fecha(self.request.query_params.get("hasta"), "hasta")
        queryset = AsistenciaDiaria.objects.filter(
            user__personal_asistencia__activo=True
        ).select_related("user", "user__worker_profile", "registrado_por")
        usuario_id = id_o_none(self.request.query_params.get("usuario"))
        if usuario_id is not None:
            queryset = queryset.filter(user_id=usuario_id)
        estado = self.request.query_params.get("estado")
        if estado in AsistenciaDiaria.Estado.values:
            queryset = queryset.filter(estado=estado)
        if desde:
            queryset = queryset.filter(fecha__gte=desde)
        if hasta:
            queryset = queryset.filter(fecha__lte=hasta)
        return queryset.order_by("-fecha", "-registrado_en")


class PromocionView(generics.GenericAPIView):
    """Registra un ascenso/cambio de cargo (solo administrador)."""

    serializer_class = PromocionSerializer
    permission_classes = [IsAdministrador]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        usuario = get_object_or_404(User, pk=datos["usuario"])
        try:
            registro = services_cargos.promover_cargo(
                usuario=usuario,
                cargo_nuevo=datos["cargo_nuevo"],
                administrador=request.user,
                motivo=datos["motivo"],
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(
            HistorialCargoSerializer(registro).data,
            status=status.HTTP_201_CREATED,
        )


class AsignarRolView(generics.GenericAPIView):
    """Asigna o revoca roles técnicos con auditoría (solo administrador)."""

    serializer_class = AsignarRolSerializer
    permission_classes = [IsAdministrador]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        usuario = get_object_or_404(User, pk=datos["usuario"])
        try:
            if datos["revocar"]:
                services_cargos.revocar_rol(usuario, datos["rol"], request.user)
                detalle = {"rol": datos["rol"].upper(), "operacion": "REVOCAR"}
            else:
                _, creada = services_cargos.asignar_rol(usuario, datos["rol"], request.user)
                detalle = {"rol": datos["rol"].upper(), "operacion": "ASIGNAR", "creada": creada}
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(detalle, status=status.HTTP_200_OK)
