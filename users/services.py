from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q

from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from auditoria.services import registrar_auditoria
from users.choices import Cargo, CARGOS_JERARQUICOS
from users.models import HistorialCargo, Rol, UserRol, WorkerProfile

User = get_user_model()

GUSTAVO_USERNAME = "gustavo.bodega"
GUSTAVO_EMAIL = "gustavo.bodega@jorgegas.cl"
GUSTAVO_NOMBRE = "Gustavo"
GUSTAVO_DEPARTAMENTO = "Bodega"
GUSTAVO_CARGO = Cargo.SUBENCARGADO_BODEGA
GUSTAVO_ROL = "BODEGUERO"

VICTOR_USERNAME = "victor.mecanico"
VICTOR_EMAIL = "victor@jorgegas.cl"
VICTOR_NOMBRE = "Víctor"
VICTOR_DEPARTAMENTO = "Taller"
VICTOR_CARGO = Cargo.MECANICO
VICTOR_ROL = "BODEGUERO"

LORETO_USERNAME = "loreto.secretaria"
LORETO_EMAIL = "loreto.secretaria@jorgegas.cl"
LORETO_NOMBRE = "Loreto"
LORETO_DEPARTAMENTO = "Oficina"
LORETO_CARGO = Cargo.SECRETARIA
LORETO_ROL = "SECRETARIA"


def obtener_roles_usuario(user):
    """Retorna una lista de nombres de rol (ej: ['BODEGUERO'])."""
    if not user or not user.is_authenticated:
        return []
    return list(
        user.user_roles.values_list("rol__nombre", flat=True).distinct()
    )


def es_administrador(user):
    """Indica si el usuario es administrador por rol o superusuario de Django."""
    if not user or not user.is_authenticated:
        return False
    if getattr(user, "is_superuser", False):
        return True
    roles = obtener_roles_usuario(user)
    return "ADMINISTRADOR" in roles or "ADMIN" in roles


def obtener_cargo_usuario(user):
    """Cargo laboral efectivo del usuario (``None`` si no tiene perfil)."""
    if not user or not user.is_authenticated:
        return None
    perfil = getattr(user, "worker_profile", None)
    if not perfil:
        return None
    return perfil.cargo_efectivo()


def es_subencargado(user):
    return obtener_cargo_usuario(user) == Cargo.SUBENCARGADO_BODEGA


def es_encargado(user):
    return obtener_cargo_usuario(user) == Cargo.ENCARGADO_BODEGA


def puede_validar_movimiento(user, movimiento):
    """Autoriza la validación de un movimiento.

    El subencargado/encargado puede revisar operaciones de terceros, pero no
    aprobar las suyas. El administrador conserva la autoridad superior. El
    resto de los operadores mantiene el comportamiento histórico para no
    romper flujos existentes; la jerarquía se evalúa por cargo, no por rol.
    """
    if not user or not user.is_authenticated:
        return False
    if getattr(user, "debe_cambiar_password", False):
        return False
    if es_administrador(user):
        return True
    if obtener_cargo_usuario(user) in CARGOS_JERARQUICOS:
        return movimiento is not None and movimiento.usuario_id != user.pk
    # Compatibilidad: los operadores sin cargo jerárquico siguen validando
    # movimientos como en la versión anterior.
    return True


def asegurar_roles_base():
    """Crea, sin duplicar, los roles base del sistema."""
    return {
        nombre: Rol.objects.get_or_create(nombre=nombre)[0]
        for nombre in (GUSTAVO_ROL, "ADMINISTRADOR")
    }


def buscar_usuario_gustavo():
    """Busca al usuario por username sugerido o por email (sin distinción de caso)."""
    return User.objects.filter(
        Q(username__iexact=GUSTAVO_USERNAME) | Q(email__iexact=GUSTAVO_EMAIL)
    ).first()


def es_usuario_gustavo(user):
    """Identifica a la cuenta de Gustavo por email o username normalizados."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    email = (getattr(user, "email", "") or "").strip().lower()
    username = (getattr(user, "username", "") or "").strip().lower()
    return email == GUSTAVO_EMAIL.lower() or username == GUSTAVO_USERNAME.lower()


def _asignar_rol_inicial(usuario, rol, origen="crear_usuario_gustavo"):
    """Asigna el rol base una sola vez y registra el cambio de permisos."""
    _, creada = UserRol.objects.get_or_create(user=usuario, rol=rol)
    if creada:
        registrar_auditoria(
            usuario=None,
            accion="CAMBIO_PERMISO",
            entidad="USUARIO",
            entidad_id=usuario.pk,
            detalle={
                "rol": rol.nombre,
                "operacion": "ASIGNAR",
                "origen": origen,
            },
        )
    return creada


def _asignar_mision_fotos_a_gustavo(usuario):
    """Reserva la misión de fotos de camiones para la cuenta de Gustavo."""
    try:
        from gamificacion.models import Misión

        Misión.objects.filter(clave="05-foto-camion").update(usuario=usuario)
    except Exception:
        # La misión puede no existir todavía si no se aplicaron las migraciones.
        pass


def asegurar_usuario_gustavo(password, forzar_password=False):
    """Crea el usuario Gustavo de forma idempotente.

    La contraseña se usa solo para establecer el hash inicial; nunca se guarda
    en el modelo, en auditoría ni en logs. Si el usuario ya existe se conserva
    su contraseña salvo que ``forzar_password`` sea True (opción
    ``--reset-password`` del comando de gestión).
    """
    if not password:
        raise ValidationError({"password": "La contraseña temporal es obligatoria."})
    password_validation.validate_password(password)

    with transaction.atomic():
        existente = buscar_usuario_gustavo()
        if existente:
            if forzar_password:
                existente.set_password(password)
                existente.debe_cambiar_password = True
                existente.save(update_fields=["password", "debe_cambiar_password"])
                for token in OutstandingToken.objects.filter(user=existente):
                    BlacklistedToken.objects.get_or_create(token=token)
            roles = asegurar_roles_base()
            _asignar_rol_inicial(existente, roles[GUSTAVO_ROL])
            WorkerProfile.objects.get_or_create(
                user=existente,
                defaults={
                    "nombre": GUSTAVO_NOMBRE,
                    "departamento": GUSTAVO_DEPARTAMENTO,
                    "cargo": Cargo(GUSTAVO_CARGO).label,
                    "cargo_codigo": GUSTAVO_CARGO,
                },
            )
            _asignar_mision_fotos_a_gustavo(existente)
            return existente, False

        try:
            with transaction.atomic():
                usuario = User.objects.create_user(
                    email=GUSTAVO_EMAIL,
                    password=password,
                    username=GUSTAVO_USERNAME,
                    nombre=GUSTAVO_NOMBRE,
                    is_active=True,
                    is_staff=False,
                    is_superuser=False,
                    debe_cambiar_password=True,
                )
                roles = asegurar_roles_base()
                _asignar_rol_inicial(usuario, roles[GUSTAVO_ROL])
                WorkerProfile.objects.create(
                    user=usuario,
                    nombre=GUSTAVO_NOMBRE,
                    departamento=GUSTAVO_DEPARTAMENTO,
                    cargo=Cargo(GUSTAVO_CARGO).label,
                    cargo_codigo=GUSTAVO_CARGO,
                )
                HistorialCargo.objects.create(
                    usuario=usuario,
                    cargo_anterior=Cargo.BODEGUERO,
                    cargo_nuevo=GUSTAVO_CARGO,
                    administrador=None,
                    motivo="Asignación inicial de cargo al crear la cuenta.",
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CAMBIO_CARGO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "cargo_anterior": Cargo.BODEGUERO,
                        "cargo_nuevo": GUSTAVO_CARGO,
                        "motivo": "Asignación inicial de cargo al crear la cuenta.",
                        "origen": "crear_usuario_gustavo",
                    },
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CREAR_USUARIO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "email": usuario.email,
                        "username": usuario.username,
                        "cargo": GUSTAVO_CARGO,
                        "rol": GUSTAVO_ROL,
                        "origen": "crear_usuario_gustavo",
                    },
                )
        except IntegrityError:
            # Creación concurrente: el otro proceso ganó la carrera.
            usuario = buscar_usuario_gustavo()
            if usuario:
                return usuario, False
            raise
    _asignar_mision_fotos_a_gustavo(usuario)
    return usuario, True


def buscar_usuario_victor():
    """Busca la cuenta de Víctor por username sugerido o por email."""
    return User.objects.filter(
        Q(username__iexact=VICTOR_USERNAME) | Q(email__iexact=VICTOR_EMAIL)
    ).first()


def es_usuario_victor(user):
    """Identifica la cuenta de Víctor por email o username normalizados."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    email = (getattr(user, "email", "") or "").strip().lower()
    username = (getattr(user, "username", "") or "").strip().lower()
    return email == VICTOR_EMAIL.lower() or username == VICTOR_USERNAME.lower()


def asegurar_usuario_victor(password, forzar_password=False):
    """Crea el usuario Víctor (Taller, Mecánico, rol BODEGUERO) de forma idempotente.

    Igual que el resto de las cuentas operativas: la contraseña se usa sólo
    para establecer el hash inicial, nunca se guarda en texto, en auditoría ni
    en logs. Si la cuenta ya existe se conserva la contraseña salvo que se
    solicite explícitamente ``--reset-password``.
    """
    if not password:
        raise ValidationError({"password": "La contraseña temporal es obligatoria."})
    password_validation.validate_password(password)

    with transaction.atomic():
        existente = buscar_usuario_victor()
        if existente:
            if forzar_password:
                existente.set_password(password)
                existente.debe_cambiar_password = True
                existente.save(update_fields=["password", "debe_cambiar_password"])
                for token in OutstandingToken.objects.filter(user=existente):
                    BlacklistedToken.objects.get_or_create(token=token)

            _asignar_rol_inicial(
                existente, asegurar_roles_base()[VICTOR_ROL], origen="crear_usuario_victor"
            )
            perfil, creado_perfil = WorkerProfile.objects.get_or_create(
                user=existente,
                defaults={
                    "nombre": VICTOR_NOMBRE,
                    "departamento": VICTOR_DEPARTAMENTO,
                    "cargo": Cargo(VICTOR_CARGO).label,
                    "cargo_codigo": VICTOR_CARGO,
                },
            )
            if not creado_perfil and perfil.cargo_efectivo() != VICTOR_CARGO:
                anterior = perfil.cargo_efectivo() or Cargo.BODEGUERO
                perfil.nombre = VICTOR_NOMBRE
                perfil.departamento = VICTOR_DEPARTAMENTO
                perfil.cargo = Cargo(VICTOR_CARGO).label
                perfil.cargo_codigo = VICTOR_CARGO
                perfil.save(
                    update_fields=[
                        "nombre",
                        "departamento",
                        "cargo",
                        "cargo_codigo",
                        "fecha_actualizacion",
                    ]
                )
                HistorialCargo.objects.create(
                    usuario=existente,
                    cargo_anterior=anterior,
                    cargo_nuevo=VICTOR_CARGO,
                    administrador=None,
                    motivo="Verificación de la cuenta: Víctor es mecánico del taller.",
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CAMBIO_CARGO",
                    entidad="USUARIO",
                    entidad_id=existente.pk,
                    detalle={
                        "cargo_anterior": anterior,
                        "cargo_nuevo": VICTOR_CARGO,
                        "motivo": "Verificación de la cuenta: Víctor es mecánico del taller.",
                        "origen": "crear_usuario_victor",
                    },
                )
            return existente, False

        try:
            with transaction.atomic():
                usuario = User.objects.create_user(
                    email=VICTOR_EMAIL,
                    password=password,
                    username=VICTOR_USERNAME,
                    nombre=VICTOR_NOMBRE,
                    is_active=True,
                    is_staff=False,
                    is_superuser=False,
                    debe_cambiar_password=True,
                )
                _asignar_rol_inicial(
                    usuario, asegurar_roles_base()[VICTOR_ROL], origen="crear_usuario_victor"
                )
                WorkerProfile.objects.create(
                    user=usuario,
                    nombre=VICTOR_NOMBRE,
                    departamento=VICTOR_DEPARTAMENTO,
                    cargo=Cargo(VICTOR_CARGO).label,
                    cargo_codigo=VICTOR_CARGO,
                )
                HistorialCargo.objects.create(
                    usuario=usuario,
                    cargo_anterior=Cargo.BODEGUERO,
                    cargo_nuevo=VICTOR_CARGO,
                    administrador=None,
                    motivo="Asignación inicial de cargo al crear la cuenta.",
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CAMBIO_CARGO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "cargo_anterior": Cargo.BODEGUERO,
                        "cargo_nuevo": VICTOR_CARGO,
                        "motivo": "Asignación inicial de cargo al crear la cuenta.",
                        "origen": "crear_usuario_victor",
                    },
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CREAR_USUARIO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "email": usuario.email,
                        "username": usuario.username,
                        "cargo": VICTOR_CARGO,
                        "rol": VICTOR_ROL,
                        "origen": "crear_usuario_victor",
                    },
                )
        except IntegrityError:
            # Creación concurrente: el otro proceso ganó la carrera.
            usuario = buscar_usuario_victor()
            if usuario:
                return usuario, False
            raise
    return usuario, True


def buscar_usuario_loreto():
    """Busca la cuenta de Loreta por username sugerido o por email."""
    return User.objects.filter(
        Q(username__iexact=LORETO_USERNAME) | Q(email__iexact=LORETO_EMAIL)
    ).first()


def es_usuario_loreto(user):
    """Identifica la cuenta de Loreta por email o username normalizados."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    email = (getattr(user, "email", "") or "").strip().lower()
    username = (getattr(user, "username", "") or "").strip().lower()
    return email == LORETO_EMAIL.lower() or username == LORETO_USERNAME.lower()


def _establecer_password_sin_validar(usuario, password):
    """Establece la contraseña sin exigir la política de validación de Django.

    Se usa para contraseñas temporales solicitadas explícitamente que no
    cumplen la longitud mínima (por ejemplo ``loreto``). La cuenta queda
    marcada para cambio obligatorio de contraseña en el primer inicio de
    sesión.
    """
    usuario.set_password(password)
    usuario.debe_cambiar_password = True
    usuario.save(update_fields=["password", "debe_cambiar_password"])


def asegurar_usuario_loreto(password, forzar_password=False):
    """Crea el usuario Loreta (Oficina, Secretaria, rol SECRETARIA) de forma idempotente.

    La contraseña se usa solo para establecer el hash inicial; nunca se guarda
    en el modelo, en auditoría ni en logs. Si la cuenta ya existe se conserva
    su contraseña salvo que se solicite explícitamente ``forzar_password``.
    """
    if not password:
        raise ValidationError({"password": "La contraseña temporal es obligatoria."})

    try:
        password_validation.validate_password(password)
    except ValidationError:
        # Contraseña temporal solicitada explícitamente aunque no cumpla la
        # política de longitud mínima; se establece igual y se obliga a cambiar.
        password_invalida = True
    else:
        password_invalida = False

    with transaction.atomic():
        existente = buscar_usuario_loreto()
        if existente:
            if forzar_password or password_invalida:
                _establecer_password_sin_validar(existente, password)
            for token in OutstandingToken.objects.filter(user=existente):
                BlacklistedToken.objects.get_or_create(token=token)

            rol_secretaria, _ = Rol.objects.get_or_create(nombre=LORETO_ROL)
            _asignar_rol_inicial(
                existente, rol_secretaria, origen="crear_usuario_loreto"
            )
            perfil, creado_perfil = WorkerProfile.objects.get_or_create(
                user=existente,
                defaults={
                    "nombre": LORETO_NOMBRE,
                    "departamento": LORETO_DEPARTAMENTO,
                    "cargo": Cargo(LORETO_CARGO).label,
                    "cargo_codigo": LORETO_CARGO,
                },
            )
            if not creado_perfil and perfil.cargo_efectivo() != LORETO_CARGO:
                anterior = perfil.cargo_efectivo() or Cargo.BODEGUERO
                perfil.nombre = LORETO_NOMBRE
                perfil.departamento = LORETO_DEPARTAMENTO
                perfil.cargo = Cargo(LORETO_CARGO).label
                perfil.cargo_codigo = LORETO_CARGO
                perfil.save(
                    update_fields=[
                        "nombre",
                        "departamento",
                        "cargo",
                        "cargo_codigo",
                        "fecha_actualizacion",
                    ]
                )
                HistorialCargo.objects.create(
                    usuario=existente,
                    cargo_anterior=anterior,
                    cargo_nuevo=LORETO_CARGO,
                    administrador=None,
                    motivo="Verificación de la cuenta: Loreta es secretaria de oficina.",
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CAMBIO_CARGO",
                    entidad="USUARIO",
                    entidad_id=existente.pk,
                    detalle={
                        "cargo_anterior": anterior,
                        "cargo_nuevo": LORETO_CARGO,
                        "motivo": "Verificación de la cuenta: Loreta es secretaria de oficina.",
                        "origen": "crear_usuario_loreto",
                    },
                )
            return existente, False

        try:
            with transaction.atomic():
                usuario = User.objects.create_user(
                    email=LORETO_EMAIL,
                    password=password,
                    username=LORETO_USERNAME,
                    nombre=LORETO_NOMBRE,
                    is_active=True,
                    is_staff=False,
                    is_superuser=False,
                    debe_cambiar_password=True,
                )
                if password_invalida:
                    _establecer_password_sin_validar(usuario, password)

                rol_secretaria, _ = Rol.objects.get_or_create(nombre=LORETO_ROL)
                _asignar_rol_inicial(
                    usuario, rol_secretaria, origen="crear_usuario_loreto"
                )
                WorkerProfile.objects.create(
                    user=usuario,
                    nombre=LORETO_NOMBRE,
                    departamento=LORETO_DEPARTAMENTO,
                    cargo=Cargo(LORETO_CARGO).label,
                    cargo_codigo=LORETO_CARGO,
                )
                HistorialCargo.objects.create(
                    usuario=usuario,
                    cargo_anterior=Cargo.BODEGUERO,
                    cargo_nuevo=LORETO_CARGO,
                    administrador=None,
                    motivo="Asignación inicial de cargo al crear la cuenta.",
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CAMBIO_CARGO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "cargo_anterior": Cargo.BODEGUERO,
                        "cargo_nuevo": LORETO_CARGO,
                        "motivo": "Asignación inicial de cargo al crear la cuenta.",
                        "origen": "crear_usuario_loreto",
                    },
                )
                registrar_auditoria(
                    usuario=None,
                    accion="CREAR_USUARIO",
                    entidad="USUARIO",
                    entidad_id=usuario.pk,
                    detalle={
                        "email": usuario.email,
                        "username": usuario.username,
                        "cargo": LORETO_CARGO,
                        "rol": LORETO_ROL,
                        "origen": "crear_usuario_loreto",
                    },
                )
        except IntegrityError:
            # Creación concurrente: el otro proceso ganó la carrera.
            usuario = buscar_usuario_loreto()
            if usuario:
                return usuario, False
            raise
    return usuario, True
