from datetime import date, timedelta

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from gamificacion.models import EventoGamificacion, Insignia, Misión, NivelConfig, UsuarioInsignia
from users.models import WorkerProfile

XP_POR_MOVIMIENTO_VALIDADO = 10
GAS_COIN_POR_MOVIMIENTO_VALIDADO = 2
XP_BIENVENIDA_PERFIL = 20
GAS_COIN_BIENVENIDA_PERFIL = 10
# Periodo fijo de las misiones que se cumplen una sola vez (fotos).
FECHA_UNICA = date(2000, 1, 1)
PERIODO_UNICO = FECHA_UNICA.isoformat()

# Nombres de rango propuestos cuando el catálogo NivelConfig no ha sido
# configurado. Es solo presentación: no crea niveles, XP ni permisos nuevos.
RANGOS_PREDETERMINADOS = {
    1: "Recluta",
    2: "Aprendiz",
    3: "Operador",
    4: "Especialista",
    5: "Veterano",
    6: "Experto",
    7: "Maestro",
    8: "Élite",
    9: "Leyenda",
    10: "Leyenda JorgeGas",
}


# ---------------------------------------------------------------------------
# Niveles
# ---------------------------------------------------------------------------

def titulo_rango(nivel):
    """Nombre visible del rango para un nivel (catálogo o propuesta por defecto)."""
    nivel = int(nivel or 1)
    config = NivelConfig.objects.filter(nivel=nivel).first()
    if config and config.titulo:
        return config.titulo
    return RANGOS_PREDETERMINADOS.get(nivel, f"Nivel {nivel}")


def progreso_nivel(profile):
    """Progreso informativo hacia el siguiente nivel configurado.

    No modifica XP, nivel, PJG ni permisos: solo expone lo que ya calcula
    ``obtener_nivel_config`` a partir del XP real del trabajador.
    """
    xp = int(getattr(profile, "xp", 0) or 0)
    actual = obtener_nivel_config(xp)
    if actual is None:
        return {
            "rango": titulo_rango(getattr(profile, "nivel", 1)),
            "nivel_actual": int(getattr(profile, "nivel", 1) or 1),
            "xp_actual": xp,
            "xp_requerido": 0,
            "xp_siguiente": None,
            "nivel_siguiente": None,
            "progreso": 0,
        }
    siguiente = (
        NivelConfig.objects.filter(xp_minimo__gt=actual.xp_minimo)
        .order_by("xp_minimo")
        .first()
    )
    rango = actual.titulo or titulo_rango(actual.nivel)
    if siguiente is None:
        return {
            "rango": rango,
            "nivel_actual": int(actual.nivel),
            "xp_actual": xp,
            "xp_requerido": int(actual.xp_minimo),
            "xp_siguiente": None,
            "nivel_siguiente": None,
            "progreso": 100,
        }
    tramo = max(int(siguiente.xp_minimo) - int(actual.xp_minimo), 1)
    avance = max(min(xp - int(actual.xp_minimo), tramo), 0)
    return {
        "rango": rango,
        "nivel_actual": int(actual.nivel),
        "xp_actual": xp,
        "xp_requerido": int(actual.xp_minimo),
        "xp_siguiente": int(siguiente.xp_minimo),
        "nivel_siguiente": int(siguiente.nivel),
        "progreso": round(avance * 100 / tramo),
    }

def obtener_nivel_config(xp):
    """Retorna el nivel aplicable para un XP dado."""
    xp = max(int(xp or 0), 0)
    return (
        NivelConfig.objects.filter(xp_minimo__lte=xp).order_by("-xp_minimo").first()
        or NivelConfig.objects.order_by("nivel").first()
    )


def obtener_nivel_actual(user):
    """Devuelve (NivelConfig, xp_actual) del trabajador autenticado."""
    profile = getattr(user, "worker_profile", None)
    xp = int(profile.xp) if profile else 0
    return obtener_nivel_config(xp), xp


# ---------------------------------------------------------------------------
# Eventos y XP
# ---------------------------------------------------------------------------

@transaction.atomic
def otorgar_xp(user, puntos, origen_tipo="", origen_id=0, periodo="", monedas=0):
    """Otorga XP una sola vez por (usuario, origen, periodo)."""
    evento, creado = EventoGamificacion.objects.get_or_create(
        user=user,
        tipo="XP_OTORGADO",
        origen_tipo=origen_tipo,
        origen_id=int(origen_id or 0),
        periodo=periodo,
        defaults={"puntos": int(puntos)},
    )
    if not creado:
        return evento

    profile, _ = WorkerProfile.objects.get_or_create(
        user=user,
        defaults={"nombre": user.nombre or user.email},
    )
    profile.xp = int(profile.xp or 0) + int(puntos)
    profile.monedas_gas_coin = int(profile.monedas_gas_coin or 0) + int(monedas or 0)
    profile.save(update_fields=["xp", "monedas_gas_coin", "fecha_actualizacion"])
    return evento


def usuario_responsable(movimiento, usuario=None):
    """Devuelve a quien ejecutó la operación (usuario que completó la tarea).

    Los eventos, recompensas y misiones se atribuyen a este usuario y no a quien
    valida el movimiento. Si se trata de un registro histórico sin responsable,
    se mantiene compatibilidad usando ``usuario`` (quien valida).
    """
    return getattr(movimiento, "usuario", None) or usuario


@transaction.atomic
def registrar_movimiento_validado(user, movimiento):
    """Registra el evento, recompensas y misiones a favor de quien hizo la tarea."""
    beneficiario = usuario_responsable(movimiento, user)
    if not beneficiario:
        return None
    periodo = timezone.localdate().isoformat()
    EventoGamificacion.objects.get_or_create(
        user=beneficiario,
        tipo="MOVIMIENTO_REGISTRADO",
        origen_tipo="MOVIMIENTO",
        origen_id=int(movimiento.pk),
        periodo=periodo,
        defaults={"puntos": 0},
    )
    evento = otorgar_xp(
        beneficiario,
        XP_POR_MOVIMIENTO_VALIDADO,
        origen_tipo="MOVIMIENTO",
        origen_id=int(movimiento.pk),
        periodo=periodo,
        monedas=GAS_COIN_POR_MOVIMIENTO_VALIDADO,
    )
    completar_misiones_del_dia(beneficiario)
    return evento


@transaction.atomic
def registrar_inventario_inicial(user, movimiento):
    """Registra el inventario inicial y concede su recompensa de misión.

    El periodo del evento es la fecha del movimiento (no la del momento en que
    se procesa), de modo que la recompensa se otorgue una sola vez incluso si
    la operación se sincroniza después.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return None
    fecha = getattr(movimiento, "fecha", None) or timezone.localdate()
    periodo = fecha.isoformat() if hasattr(fecha, "isoformat") else str(fecha)
    evento, _ = EventoGamificacion.objects.get_or_create(
        user=user,
        tipo=EventoGamificacion.Tipo.INVENTARIO_INICIAL,
        origen_tipo="MOVIMIENTO",
        origen_id=int(movimiento.pk),
        periodo=periodo,
        defaults={
            "puntos": 0,
            "descripcion": "Inventario inicial registrado.",
        },
    )
    completar_misiones(user, fecha=fecha)
    evaluar_insignias(user)
    return evento


@transaction.atomic
def registrar_evento_operativo(
    user,
    *,
    tipo,
    origen_tipo="",
    origen_id=0,
    fecha=None,
    descripcion="",
):
    """Registra un evento operativo idempotente y evalúa las misiones del día.

    Lo usan las acciones reales que no otorgan XP por sí mismas (conteo de
    bodega, asistencia y operaciones de camiones). El ``periodo`` es la fecha de
    la operación para que la misión se acredite una sola vez por día.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return None
    fecha = fecha or timezone.localdate()
    periodo = fecha.isoformat() if hasattr(fecha, "isoformat") else str(fecha)
    evento, _creado = EventoGamificacion.objects.get_or_create(
        user=user,
        tipo=tipo,
        origen_tipo=origen_tipo,
        origen_id=int(origen_id or 0),
        periodo=periodo,
        defaults={"puntos": 0, "descripcion": descripcion or ""},
    )
    completar_misiones(user, fecha=fecha)
    return evento


@transaction.atomic
def registrar_foto_perfil(user):
    """Registra la foto de perfil y evalúa la misión única correspondiente."""
    if not user or not getattr(user, "is_authenticated", False):
        return None
    return registrar_evento_operativo(
        user,
        tipo=EventoGamificacion.Tipo.FOTO_PERFIL,
        origen_tipo="USUARIO",
        origen_id=int(user.pk),
        fecha=FECHA_UNICA,
        descripcion="Foto de perfil agregada.",
    )


@transaction.atomic
def registrar_foto_camion(user, camion):
    """Registra una foto de camión y evalúa la misión única correspondiente."""
    if not user or not getattr(user, "is_authenticated", False):
        return None
    return registrar_evento_operativo(
        user,
        tipo=EventoGamificacion.Tipo.FOTO_CAMION,
        origen_tipo="CAMION",
        origen_id=int(camion.pk),
        fecha=FECHA_UNICA,
        descripcion=f"Foto del camión {getattr(camion, 'patente', '')} subida.",
    )


# ---------------------------------------------------------------------------
# Misiones
# ---------------------------------------------------------------------------

def _misiones_para(user):
    """Misiones globales más las asignadas específicamente al usuario."""
    return Misión.objects.filter(Q(usuario__isnull=True) | Q(usuario=user))


def _periodo_mision(misión, hoy):
    if misión.frecuencia == Misión.Frecuencia.DIARIA:
        return hoy
    if misión.frecuencia == Misión.Frecuencia.SEMANAL:
        return hoy - timedelta(days=hoy.weekday())
    if misión.frecuencia == Misión.Frecuencia.UNICA:
        # Periodo fijo: la recompensa se entrega una sola vez en toda la vida.
        return FECHA_UNICA
    return None


def _tipos_mision(misión) -> list:
    """Devuelve los tipos de evento que alimentan la métrica de una misión.

    La métrica de la misión no es el tipo de evento: por ejemplo, otorgar XP
    registra ``XP_OTORGADO``, no ``XP``. Sin esta correspondencia las misiones
    de XP nunca progresaban.
    """
    correspondencias = {
        # Se conserva el valor legado para no descartar eventos ya registrados.
        Misión.Metrica.REGISTROS: [
            EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
            Misión.Metrica.REGISTROS,
        ],
        Misión.Metrica.XP: [
            EventoGamificacion.Tipo.XP_OTORGADO,
            Misión.Metrica.XP,
        ],
        Misión.Metrica.INVENTARIO_INICIAL: [
            EventoGamificacion.Tipo.INVENTARIO_INICIAL
        ],
        Misión.Metrica.CONTEO_BODEGA: [
            EventoGamificacion.Tipo.CONTEO_BODEGA
        ],
        Misión.Metrica.ASISTENCIA: [
            EventoGamificacion.Tipo.ASISTENCIA_DIARIA
        ],
        # La misión de camiones se cumple con una operación de cada sentido.
        Misión.Metrica.CAMIONES: [
            EventoGamificacion.Tipo.CAMION_RECARGA,
            EventoGamificacion.Tipo.CAMION_DESCARGA,
        ],
        Misión.Metrica.FOTO_PERFIL: [EventoGamificacion.Tipo.FOTO_PERFIL],
        Misión.Metrica.FOTO_CAMION: [EventoGamificacion.Tipo.FOTO_CAMION],
    }
    return correspondencias.get(misión.metrica, [misión.metrica])


def _valor_mision(user, misión, periodo_fecha) -> int:
    tipos = _tipos_mision(misión)
    periodo = periodo_fecha.isoformat() if hasattr(periodo_fecha, "isoformat") else str(periodo_fecha)
    consulta = EventoGamificacion.objects.filter(
        user=user,
        tipo__in=tipos,
        periodo=periodo,
    )
    if misión.metrica == Misión.Metrica.XP:
        return int(consulta.aggregate(total=Sum("puntos"))["total"] or 0)
    if misión.metrica == Misión.Metrica.CAMIONES:
        # Se requiere una operación de cada sentido: dos recargas solas no
        # completan la misión “Recarga y descarga camiones”.
        return len(set(consulta.values_list("tipo", flat=True)))
    return consulta.count()


def _mision_completada(user, misión, periodo_fecha) -> bool:
    return _valor_mision(user, misión, periodo_fecha) >= int(misión.objetivo or 0)


def conceder_mision(user, misión, periodo_fecha) -> bool:
    periodo = periodo_fecha.isoformat()
    ya_concedida = EventoGamificacion.objects.filter(
        user=user,
        tipo="MISSION_COMPLETADA",
        origen_id=int(misión.pk),
        periodo=periodo,
    ).exists()
    if ya_concedida:
        return False
    EventoGamificacion.objects.create(
        user=user,
        tipo="MISSION_COMPLETADA",
        puntos=int(misión.recompensa_xp),
        origen_tipo="MISION",
        origen_id=int(misión.pk),
        periodo=periodo,
    )
    otorgar_xp(
        user,
        int(misión.recompensa_xp),
        origen_tipo="MISION",
        origen_id=int(misión.pk),
        periodo=periodo,
        monedas=int(misión.recompensa_monedas or 0),
    )
    return True


def completar_misiones(user, fecha=None):
    """Evalúa misiones para una fecha y concede recompensas una vez por periodo."""
    fecha = fecha or timezone.localdate()
    completadas = []
    for misión in _misiones_para(user).filter(activa=True):
        periodo_fecha = _periodo_mision(misión, fecha)
        if periodo_fecha is None:
            continue
        if _mision_completada(user, misión, periodo_fecha):
            completadas.append(
                {"misión": misión, "concedida": conceder_mision(user, misión, periodo_fecha)}
            )
    return completadas


def completar_misiones_del_dia(user):
    """Evalúa las misiones del día en curso."""
    return completar_misiones(user)


def sincronizar_recompensas_inventario_inicial(user):
    """Recupera recompensas pendientes de inventario inicial ya registrado.

    Se llama al consultar el perfil o las misiones, por lo que cubre operaciones
    ingresadas antes de que existiera la misión o cuya recompensa quedó sin
    acreditar. Es idempotente: no duplica eventos ni recompensas.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return []
    from inventario.models import MovimientoInventario

    concedidas = []
    movimientos = MovimientoInventario.objects.filter(usuario=user, es_inicial=True)
    for movimiento in movimientos:
        fecha = getattr(movimiento, "fecha", None) or timezone.localdate()
        periodo = fecha.isoformat() if hasattr(fecha, "isoformat") else str(fecha)
        # La misión se paga una sola vez por periodo: si ya hay recompensa
        # otorgada para esa fecha, no se vuelve a evaluar el movimiento.
        ya_recompensado = EventoGamificacion.objects.filter(
            user=user,
            tipo=EventoGamificacion.Tipo.XP_OTORGADO,
            origen_tipo="MISION",
            periodo=periodo,
            origen_id__in=_misiones_para(user).filter(
                activa=True, metrica=Misión.Metrica.INVENTARIO_INICIAL
            ).values_list("pk", flat=True),
        ).exists()
        if ya_recompensado:
            continue
        registrar_inventario_inicial(user, movimiento)
        concedidas.append(movimiento)
    return concedidas


def misiones_con_progreso(user):
    """Retorna misiones activas con progreso real del usuario en el periodo actual."""
    sincronizar_recompensas_inventario_inicial(user)
    hoy = timezone.localdate()
    resultado = []
    for misión in _misiones_para(user).filter(activa=True):
        periodo_fecha = _periodo_mision(misión, hoy)
        periodo = periodo_fecha.isoformat() if periodo_fecha else ""
        actual = _valor_mision(user, misión, periodo_fecha) if periodo_fecha else 0
        objetivo = int(misión.objetivo or 0)
        completada = EventoGamificacion.objects.filter(
            user=user,
            tipo="MISSION_COMPLETADA",
            origen_id=int(misión.pk),
            periodo=periodo,
        ).exists() if periodo else False
        # Si alcanzó el objetivo pero aún no se concedió, lo concedemos idempotentemente.
        if periodo_fecha and not completada and actual >= objetivo and objetivo > 0:
            conceder_mision(user, misión, periodo_fecha)
            completada = True
        resultado.append(
            {
                "mision": misión,
                "actual": min(actual, objetivo) if objetivo else actual,
                "objetivo": objetivo,
                "progreso": round(min(actual, objetivo) * 100 / objetivo) if objetivo else 0,
                "completada": completada,
                "periodo": periodo,
            }
        )
    return resultado


# ---------------------------------------------------------------------------
# Insignias
# ---------------------------------------------------------------------------

def evaluar_insignias(user):
    """Evalúa criterios simples y concede insignias no obtenidas."""
    profile = getattr(user, "worker_profile", None)
    xp = int(profile.xp) if profile else 0
    nivel = int(profile.nivel) if profile else 1
    movimientos = EventoGamificacion.objects.filter(user=user, tipo="MOVIMIENTO_REGISTRADO").count()
    cursos = EventoGamificacion.objects.filter(user=user, origen_tipo="CAPACITACION").count()

    criterios = [
        {"clave": "PRIMER_MOVIMIENTO", "condicion": movimientos >= 1, "detalle": "Primer movimiento registrado."},
        {"clave": "XP_50", "condicion": xp >= 50, "detalle": "50 puntos de experiencia alcanzados."},
        {"clave": "NIVEL_3", "condicion": nivel >= 3, "detalle": "Nivel 3 alcanzado."},
        {"clave": "PRIMER_CURSO", "condicion": cursos >= 1, "detalle": "Primer curso completado."},
        {"clave": "CINCO_CURSOS", "condicion": cursos >= 5, "detalle": "Cinco cursos completados."},
    ]

    concedidas = set(
        UsuarioInsignia.objects.filter(user=user).values_list("insignia__clave", flat=True)
    )
    nuevas = []
    for criterio in criterios:
        if criterio["condicion"] and criterio["clave"] not in concedidas:
            insignia = Insignia.objects.filter(clave=criterio["clave"]).first()
            if insignia:
                UsuarioInsignia.objects.create(
                    user=user,
                    insignia=insignia,
                    motivo=criterio["detalle"],
                )
                EventoGamificacion.objects.create(
                    user=user,
                    tipo="BADGE_OTORGADO",
                    puntos=0,
                    origen_tipo="INSIGNIA",
                    origen_id=int(insignia.pk),
                    periodo="",
                )
                nuevas.append(insignia)
    return nuevas


def bienvenida_completa(user):
    """Indica si el usuario completó los datos mínimos de bienvenida."""
    nombre = (getattr(user, "nombre", "") or "").strip()
    fecha_nacimiento = getattr(user, "fecha_nacimiento", None)
    email = (getattr(user, "email", "") or "").strip()
    return bool(nombre and fecha_nacimiento and email)


@transaction.atomic
def registrar_bienvenida_completada(user):
    """Otorga recompensa única cuando el perfil de bienvenida está completo."""
    if not user or not getattr(user, "is_authenticated", False):
        return {"otorgado": False, "motivo": "usuario_invalido"}
    if not bienvenida_completa(user):
        return {"otorgado": False, "motivo": "incompleto"}

    ya_otorgado = EventoGamificacion.objects.filter(
        user=user,
        tipo="XP_OTORGADO",
        origen_tipo="BIENVENIDA",
        origen_id=int(user.pk),
        periodo="",
    ).exists()
    if ya_otorgado:
        return {"otorgado": False, "motivo": "ya_otorgado"}

    evento = otorgar_xp(
        user,
        XP_BIENVENIDA_PERFIL,
        origen_tipo="BIENVENIDA",
        origen_id=int(user.pk),
        periodo="",
        monedas=GAS_COIN_BIENVENIDA_PERFIL,
    )
    if evento and not evento.descripcion:
        evento.descripcion = "Perfil de bienvenida completado."
        evento.save(update_fields=["descripcion"])
    evaluar_insignias(user)
    return {
        "otorgado": True,
        "xp": XP_BIENVENIDA_PERFIL,
        "pjg": GAS_COIN_BIENVENIDA_PERFIL,
        "evento_id": getattr(evento, "pk", None),
    }
