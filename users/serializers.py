from django.contrib.auth import password_validation
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.utils import timezone
from django.utils.http import urlsafe_base64_decode
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from users.choices import Cargo
from users.models import AsistenciaDiaria, HistorialCargo, PersonalAsistencia, Rol, User, UserRol, WorkerProfile
from users.services import es_usuario_gustavo, es_usuario_loreto


def obtener_roles_usuario(user):
    return list(user.user_roles.values_list("rol__nombre", flat=True))


def revocar_tokens_usuario(user):
    """Invalida todos los tokens de actualización vigentes del usuario."""
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Agrega datos del usuario y sus roles a la respuesta del login."""

    default_error_messages = {
        "no_active_account": "Correo electrónico o contraseña incorrectos."
    }

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["email"] = user.email
        token["nombre"] = user.nombre
        token["roles"] = obtener_roles_usuario(user)
        token["debe_cambiar_password"] = bool(getattr(user, "debe_cambiar_password", False))
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        user = self.user
        data["user"] = {
            "id": user.id,
            "email": user.email,
            "nombre": user.nombre,
            "roles": obtener_roles_usuario(user),
            "es_gustavo": es_usuario_gustavo(user),
            "es_loreto": es_usuario_loreto(user),
        }
        return data


class CambiarPasswordSerializer(serializers.Serializer):
    password_actual = serializers.CharField(write_only=True)
    password_nueva = serializers.CharField(write_only=True)

    def validate_password_actual(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("La contraseña actual es incorrecta.")
        return value

    def validate_password_nueva(self, value):
        password_validation.validate_password(value, self.context["request"].user)
        return value

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["password_nueva"])
        user.debe_cambiar_password = False
        user.save(update_fields=["password", "debe_cambiar_password"])
        revocar_tokens_usuario(user)
        return user


class SolicitarResetPasswordSerializer(serializers.Serializer):
    """Correo del usuario que olvidó su contraseña."""

    email = serializers.EmailField()


class ConfirmarResetPasswordSerializer(serializers.Serializer):
    """Valida el enlace enviado por correo y define la nueva contraseña."""

    uid = serializers.CharField()
    token = serializers.CharField()
    password_nueva = serializers.CharField(write_only=True)

    default_error_messages = {
        "enlace_invalido": "El enlace no es válido o ya expiró. Solicita uno nuevo.",
    }

    def validate(self, attrs):
        try:
            user_id = urlsafe_base64_decode(attrs["uid"]).decode()
            user = User.objects.filter(pk=int(user_id), is_active=True).first()
        except (TypeError, ValueError, UnicodeDecodeError, OverflowError):
            user = None

        if user is None or not default_token_generator.check_token(user, attrs["token"]):
            self.fail("enlace_invalido")

        password_validation.validate_password(attrs["password_nueva"], user)
        attrs["user"] = user
        return attrs

    def save(self, **kwargs):
        user = self.validated_data["user"]
        user.set_password(self.validated_data["password_nueva"])
        user.debe_cambiar_password = False
        user.save(update_fields=["password", "debe_cambiar_password"])
        revocar_tokens_usuario(user)
        return user


class UserSerializer(serializers.ModelSerializer):
    roles = serializers.SerializerMethodField()
    edad = serializers.SerializerMethodField()
    es_gustavo = serializers.SerializerMethodField()
    es_loreto = serializers.SerializerMethodField()
    foto = serializers.ImageField(read_only=True, allow_null=True)
    # Sin password, ModelSerializer crea usuarios con hash inutilizable y
    # nadie puede iniciar sesión con la cuenta recién creada.
    password = serializers.CharField(write_only=True, required=True)
    rol = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "nombre",
            "telefono",
            "fecha_nacimiento",
            "edad",
            "foto",
            "roles",
            "es_gustavo",
            "es_loreto",
            "password",
            "rol",
            "debe_cambiar_password",
            "is_active",
            "is_staff",
            "is_superuser",
            "date_joined",
        ]
        # Un administrador de rol no puede auto-asignarse superuser ni
        # saltarse el cambio de contraseña temporal a través de la API.
        read_only_fields = [
            "debe_cambiar_password",
            "is_staff",
            "is_superuser",
            "date_joined",
        ]

    def validate_password(self, value):
        password_validation.validate_password(value)
        return value

    def get_roles(self, obj):
        return obtener_roles_usuario(obj)

    def get_es_gustavo(self, obj):
        return es_usuario_gustavo(obj)

    def get_es_loreto(self, obj):
        return es_usuario_loreto(obj)

    def create(self, validated_data):
        from users.services_cargos import asignar_rol

        password = validated_data.pop("password")
        rol = validated_data.pop("rol", "")
        usuario = User.objects.create_user(password=password, **validated_data)
        WorkerProfile.objects.get_or_create(
            user=usuario,
            defaults={"nombre": usuario.nombre or usuario.email},
        )
        if rol:
            peticion = self.context.get("request")
            asignar_rol(usuario, rol, getattr(peticion, "user", None))
        return usuario

    def get_edad(self, obj):
        nacimiento = getattr(obj, "fecha_nacimiento", None)
        if not nacimiento:
            return None
        from django.utils import timezone

        hoy = timezone.localdate()
        edad = hoy.year - nacimiento.year - (
            (hoy.month, hoy.day) < (nacimiento.month, nacimiento.day)
        )
        return max(edad, 0)


class MeUpdateSerializer(serializers.ModelSerializer):
    foto = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = User
        fields = ["nombre", "telefono", "fecha_nacimiento", "foto"]

    def validate_nombre(self, value):
        nombre = (value or "").strip()
        if not nombre:
            raise serializers.ValidationError("El nombre es obligatorio.")
        return nombre

    def validate_fecha_nacimiento(self, value):
        if value is None:
            return value
        from django.utils import timezone

        hoy = timezone.localdate()
        if value > hoy:
            raise serializers.ValidationError("La fecha de nacimiento no puede ser futura.")
        edad = hoy.year - value.year - ((hoy.month, hoy.day) < (value.month, value.day))
        if edad < 14:
            raise serializers.ValidationError("Debes tener al menos 14 años.")
        if edad > 120:
            raise serializers.ValidationError("Ingresa una fecha de nacimiento válida.")
        return value

    def validate_foto(self, value):
        if not value:
            return value
        max_bytes = 5 * 1024 * 1024
        if getattr(value, "size", 0) > max_bytes:
            raise serializers.ValidationError("La foto no puede superar 5 MB.")
        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type and not content_type.startswith("image/"):
            raise serializers.ValidationError("El archivo debe ser una imagen.")
        return value


class AsistenciaDiariaSerializer(serializers.ModelSerializer):
    class Meta:
        model = AsistenciaDiaria
        fields = [
            "id",
            "fecha",
            "estado",
            "observaciones",
            "registrado_en",
            "actualizado_en",
        ]
        read_only_fields = ["id", "registrado_en", "actualizado_en"]

    def validate_fecha(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("La fecha no puede ser futura.")
        return value


class UsuarioAsistenciaSerializer(serializers.ModelSerializer):
    """Datos mínimos de un usuario para elegirlo como personal."""

    cargo = serializers.SerializerMethodField()
    cargo_nombre = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "nombre", "email", "cargo", "cargo_nombre"]

    @staticmethod
    def cargo_de(obj):
        perfil = getattr(obj, "worker_profile", None)
        return perfil.cargo_efectivo() if perfil else None

    def get_cargo(self, obj):
        return self.cargo_de(obj)

    def get_cargo_nombre(self, obj):
        codigo = self.cargo_de(obj)
        return dict(Cargo.choices).get(codigo, codigo or "Cargo no registrado")


class AsistenciaPersonalSerializer(serializers.ModelSerializer):
    usuario = UsuarioAsistenciaSerializer(source="user", read_only=True)
    estado_display = serializers.CharField(source="get_estado_display", read_only=True)
    registrado_por_nombre = serializers.SerializerMethodField()

    class Meta:
        model = AsistenciaDiaria
        fields = [
            "id",
            "usuario",
            "fecha",
            "estado",
            "estado_display",
            "observaciones",
            "registrado_por",
            "registrado_por_nombre",
            "registrado_en",
            "actualizado_en",
        ]
        read_only_fields = fields

    def get_registrado_por_nombre(self, obj):
        if not obj.registrado_por:
            return None
        return obj.registrado_por.nombre or obj.registrado_por.email


class PersonalAsistenciaSerializer(serializers.ModelSerializer):
    usuario = UsuarioAsistenciaSerializer(read_only=True)
    asistencia = AsistenciaPersonalSerializer(read_only=True)

    class Meta:
        model = PersonalAsistencia
        fields = ["id", "usuario", "activo", "creado_en", "asistencia"]
        read_only_fields = fields


class PersonalAsistenciaAltaSerializer(serializers.Serializer):
    usuario = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    def validate_usuario(self, value):
        if not value.is_active:
            raise serializers.ValidationError("El usuario está inactivo.")
        if es_usuario_gustavo(value):
            raise serializers.ValidationError("Gustavo no puede agregarse a su propio personal.")
        return value


class AsistenciaPersonalCrearSerializer(serializers.Serializer):
    usuario = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())
    fecha = serializers.DateField()
    estado = serializers.ChoiceField(choices=AsistenciaDiaria.Estado.choices)
    observaciones = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_fecha(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("La fecha no puede ser futura.")
        return value

    def validate_usuario(self, value):
        if not PersonalAsistencia.objects.filter(usuario=value, activo=True).exists():
            raise serializers.ValidationError("El usuario no está en el personal activo.")
        return value


class WorkerProfileSerializer(serializers.ModelSerializer):
    usuario_email = serializers.EmailField(source="user.email", read_only=True)
    usuario_nombre = serializers.CharField(source="user.nombre", read_only=True)
    cargo_efectivo = serializers.CharField(read_only=True)
    # Datos de presentación calculados con el XP existente (sin crear un
    # segundo sistema de niveles ni otorgar permisos).
    rango = serializers.SerializerMethodField()
    progreso_nivel = serializers.SerializerMethodField()

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "user",
            "usuario_email",
            "usuario_nombre",
            "nombre",
            "cargo",
            "cargo_codigo",
            "cargo_efectivo",
            "departamento",
            "nivel",
            "xp",
            "monedas_gas_coin",
            "fecha_creacion",
            "fecha_actualizacion",
            "rango",
            "progreso_nivel",
        ]
        read_only_fields = ["id", "user", "nivel", "xp", "monedas_gas_coin", "fecha_creacion", "fecha_actualizacion"]

    def get_rango(self, obj):
        from gamificacion.services import titulo_rango

        return titulo_rango(obj.nivel)

    def get_progreso_nivel(self, obj):
        from gamificacion.services import progreso_nivel

        return progreso_nivel(obj)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        from users.services import es_administrador

        if es_administrador(instance.user):
            data["cargo"] = "Encargado del programa"
            data["cargo_codigo"] = None
            data["cargo_efectivo"] = "ENCARGADO_PROGRAMA"
            data["departamento"] = data.get("departamento") or "Administración"
        return data


class HistorialCargoSerializer(serializers.ModelSerializer):
    usuario_email = serializers.EmailField(source="user.email", read_only=True)
    administrador_email = serializers.EmailField(
        source="administrador.email", read_only=True, allow_null=True
    )

    class Meta:
        model = HistorialCargo
        fields = [
            "id",
            "fecha",
            "usuario",
            "usuario_email",
            "cargo_anterior",
            "cargo_nuevo",
            "administrador",
            "administrador_email",
            "motivo",
        ]
        read_only_fields = fields


class PromocionSerializer(serializers.Serializer):
    usuario = serializers.IntegerField()
    cargo_nuevo = serializers.ChoiceField(choices=Cargo.choices)
    motivo = serializers.CharField(trim_whitespace=True)


class AsignarRolSerializer(serializers.Serializer):
    usuario = serializers.IntegerField()
    rol = serializers.CharField(max_length=50)
    revocar = serializers.BooleanField(default=False)


class UserAdminCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    nombre = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    telefono = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, min_length=8)
    rol = serializers.CharField(max_length=50, required=False, allow_blank=True, default="BODEGUERO")
    is_active = serializers.BooleanField(required=False, default=True)

    def validate_email(self, value):
        email = User.objects.normalize_email(value)
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("Ya existe un usuario con este correo.")
        return email

    def validate_rol(self, value):
        rol = str(value or "").strip().upper()
        if rol and rol not in {"ADMINISTRADOR", "ADMIN", "BODEGUERO"}:
            # Permite roles existentes; se normaliza a mayúsculas.
            pass
        return rol

    def create(self, validated_data):
        rol_nombre = (validated_data.pop("rol", "") or "BODEGUERO").strip().upper()
        password = validated_data.pop("password")
        with transaction.atomic():
            user = User.objects.create_user(password=password, **validated_data)
            if rol_nombre:
                rol, _ = Rol.objects.get_or_create(nombre=rol_nombre)
                UserRol.objects.get_or_create(user=user, rol=rol)
                if rol_nombre in {"ADMINISTRADOR", "ADMIN"}:
                    user.is_staff = True
                    user.is_superuser = True
                    user.save(update_fields=["is_staff", "is_superuser"])
            WorkerProfile.objects.get_or_create(
                user=user,
                defaults={
                    "nombre": user.nombre or user.email,
                    "departamento": "Administración" if rol_nombre in {"ADMINISTRADOR", "ADMIN"} else "Bodega",
                    "cargo": "Encargado del programa" if rol_nombre in {"ADMINISTRADOR", "ADMIN"} else Cargo.BODEGUERO.label,
                    "cargo_codigo": Cargo.BODEGUERO,
                },
            )
        return user


class UserAdminUpdateSerializer(serializers.Serializer):
    nombre = serializers.CharField(max_length=120, required=False, allow_blank=True)
    telefono = serializers.CharField(max_length=20, required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)
    password = serializers.CharField(write_only=True, min_length=8, required=False, allow_blank=False)
    rol = serializers.CharField(max_length=50, required=False, allow_blank=True)

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        rol_nombre = validated_data.pop("rol", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        if rol_nombre is not None:
            rol_nombre = str(rol_nombre or "").strip().upper()
            with transaction.atomic():
                UserRol.objects.filter(user=instance).delete()
                if rol_nombre:
                    rol, _ = Rol.objects.get_or_create(nombre=rol_nombre)
                    UserRol.objects.get_or_create(user=instance, rol=rol)
                    es_admin = rol_nombre in {"ADMINISTRADOR", "ADMIN"}
                    instance.is_staff = es_admin
                    instance.is_superuser = es_admin
        instance.save()
        return instance
