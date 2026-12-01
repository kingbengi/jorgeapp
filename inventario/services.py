from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from auditoria.services import registrar_auditoria
from config.params import fecha_o_none
from flota.models import Camion
from inventario.models import (
    Bodega,
    CategoriaCilindro,
    ConteoBodega,
    InventarioDiario,
    MovimientoInventario,
    SalidaCamion,
    SolicitudAjuste,
)

TIPO_COMPRA = MovimientoInventario.Tipo.COMPRA
TIPO_VENTA = MovimientoInventario.Tipo.VENTA
TIPO_MERMA = MovimientoInventario.Tipo.MERMA
TIPO_ENTRADA = MovimientoInventario.Tipo.ENTRADA
TIPO_SALIDA = MovimientoInventario.Tipo.SALIDA
TIPO_DEVOLUCION = MovimientoInventario.Tipo.DEVOLUCION
TIPO_INTERCAMBIO = MovimientoInventario.Tipo.INTERCAMBIO
TIPO_CANJE = MovimientoInventario.Tipo.CANJE

ESTADO_LLENO = MovimientoInventario.EstadoCilindro.LLENO
ESTADO_VACIO = MovimientoInventario.EstadoCilindro.VACIO
ESTADOS = (ESTADO_LLENO, ESTADO_VACIO)

TIPOS_VALIDOS = [tipo for tipo, _ in MovimientoInventario.Tipo.choices]
TIPOS_CON_RECUPERACION = {TIPO_VENTA, TIPO_INTERCAMBIO, TIPO_CANJE}
UN_DIA = timedelta(days=1)

CATEGORIAS_PREDEFINIDAS = [
    {"slug": "5KG", "nombre": "5 KG", "descripcion": "Tanque de 5 kilogramos de capacidad.", "orden": 1},
    {"slug": "11KG", "nombre": "11 KG", "descripcion": "Tanque de 11 kilogramos de capacidad.", "orden": 2},
    {"slug": "15KG", "nombre": "15 KG", "descripcion": "Tanque de 15 kilogramos de capacidad.", "orden": 3},
    {"slug": "45KG", "nombre": "45 KG", "descripcion": "Tanque de 45 kilogramos de capacidad.", "orden": 4},
]

CAMPOS_RESUMEN = (
    "inicial",
    "inicial_lleno",
    "inicial_vacio",
    "compras",
    "ventas",
    "mermas",
    "devoluciones",
    "intercambios",
    "canjes",
    "entradas",
    "salidas",
    "entradas_lleno",
    "entradas_vacio",
    "salidas_lleno",
    "salidas_vacio",
    "recuperaciones",
    "final",
    "final_lleno",
    "final_vacio",
)


# ---------------------------------------------------------------------------
# Categorías
# ---------------------------------------------------------------------------

def asegurar_categorias() -> list:
    """Garantiza el catálogo base de categorías de cilindros."""
    for config in CATEGORIAS_PREDEFINIDAS:
        categoria = CategoriaCilindro.objects.filter(slug=config["slug"]).first()
        if categoria is None:
            CategoriaCilindro.objects.create(
                slug=config["slug"],
                nombre=config["nombre"],
                descripcion=config.get("descripcion", ""),
                orden=config.get("orden", 0),
            )
    return list(CategoriaCilindro.objects.filter(activo=True).order_by("orden", "nombre"))


def obtener_categorias() -> list:
    """Retorna las categorías activas, creando las predefinidas si es necesario."""
    return asegurar_categorias()


def _resolver_categoria(categoria):
    """Acepta un slug o una instancia de CategoriaCilindro."""
    if isinstance(categoria, CategoriaCilindro):
        return categoria
    slug = str(categoria or "").upper()
    return next((c for c in obtener_categorias() if c.slug == slug), None)


def _resolver_bodega(bodega):
    """Acepta una instancia, ID, código o nombre de Bodega. ``None`` = global."""
    if not bodega:
        return None
    if isinstance(bodega, Bodega):
        return bodega
    valor = str(bodega).strip()
    if valor.isdigit():
        return Bodega.objects.filter(pk=int(valor)).first()
    return Bodega.objects.filter(Q(codigo__iexact=valor) | Q(nombre__iexact=valor)).first()


# ---------------------------------------------------------------------------
# Normalización y deltas de bodega
# ---------------------------------------------------------------------------

def _estado_por_defecto(tipo):
    """Estado por defecto del cilindro principal según el tipo de operación."""
    if tipo in (TIPO_DEVOLUCION,):
        return ESTADO_VACIO
    return ESTADO_LLENO


def _resolver_estado(valor, por_defecto):
    if not valor:
        return por_defecto
    estado = str(valor).upper()
    if estado not in ESTADOS:
        raise ValidationError({"estado": f"Estado de cilindro no válido: {valor}."})
    return estado


def normalizar_datos_movimiento(
    *,
    tipo=None,
    cantidad=None,
    estado=None,
    recuperacion=0,
    estado_recuperacion=None,
):
    """Valida y normaliza los datos de una operación de bodega.

    Las operaciones compuestas (venta con intercambio, intercambio y canje)
    se modelan en un único registro: `cantidad` es la pierna principal y
    `recuperacion` la pierna de entrada, con estados independientes.
    """
    tipo = str(tipo or TIPO_COMPRA).upper()
    if tipo not in TIPOS_VALIDOS:
        raise ValidationError({"tipo": f"Tipo de movimiento no válido: {tipo}."})

    cantidad = int(cantidad or 0)
    if cantidad <= 0:
        raise ValidationError({"cantidad": "La cantidad debe ser un valor mayor a cero."})

    recuperacion = int(recuperacion or 0)
    if recuperacion < 0:
        raise ValidationError({"recuperacion": "La recuperación no puede ser negativa."})

    estado = _resolver_estado(estado, _estado_por_defecto(tipo))
    estado_recuperacion = _resolver_estado(estado_recuperacion, ESTADO_VACIO)

    if tipo in (TIPO_VENTA, TIPO_INTERCAMBIO):
        # Una venta siempre entrega llenos; la recuperación, cuando existe,
        # siempre son vacíos. Esto conserva la interpretación histórica.
        estado = ESTADO_LLENO
        estado_recuperacion = ESTADO_VACIO
        if recuperacion > cantidad:
            raise ValidationError(
                {
                    "recuperacion": (
                        "No se pueden recuperar más cilindros que los entregados "
                        f"({recuperacion} > {cantidad})."
                    )
                }
            )
    elif tipo not in TIPOS_CON_RECUPERACION:
        recuperacion = 0

    return {
        "tipo": tipo,
        "cantidad": cantidad,
        "estado": estado,
        "recuperacion": recuperacion,
        "estado_recuperacion": estado_recuperacion,
    }


def calcular_deltas(tipo, estado, cantidad, recuperacion=0, estado_recuperacion=ESTADO_VACIO):
    """Devuelve el delta de saldo por estado para una operación.

    Convención: COMPRA/ENTRADA/DEVOLUCIÓN suman; VENTA/INTERCAMBIO/MERMA/SALIDA
    restan; CANJE resta `cantidad` del estado indicado y suma `recuperacion`
    del estado indicado, sin exigir cantidades equivalentes.
    """
    delta = {ESTADO_LLENO: 0, ESTADO_VACIO: 0}

    if tipo in (TIPO_COMPRA, TIPO_ENTRADA, TIPO_DEVOLUCION):
        delta[estado] += cantidad
    elif tipo in (TIPO_VENTA, TIPO_INTERCAMBIO):
        delta[ESTADO_LLENO] -= cantidad
        delta[ESTADO_VACIO] += recuperacion
    elif tipo in (TIPO_MERMA, TIPO_SALIDA):
        delta[estado] -= cantidad
    elif tipo == TIPO_CANJE:
        delta[estado] -= cantidad
        delta[estado_recuperacion] += recuperacion
    else:
        raise ValidationError({"tipo": f"Tipo de movimiento no válido: {tipo}."})
    return delta


def deltas_para_movimiento(movimiento):
    return calcular_deltas(
        movimiento.tipo,
        movimiento.estado,
        movimiento.cantidad,
        movimiento.recuperacion,
        movimiento.estado_recuperacion,
    )


def _saldos_vacios():
    return {ESTADO_LLENO: 0, ESTADO_VACIO: 0}


def _copiar_saldos(saldos):
    return {slug: dict(valores) for slug, valores in saldos.items()}


def _con_totales(saldos):
    return {
        slug: {
            ESTADO_LLENO: int(valores.get(ESTADO_LLENO, 0) or 0),
            ESTADO_VACIO: int(valores.get(ESTADO_VACIO, 0) or 0),
            "TOTAL": int(valores.get(ESTADO_LLENO, 0) or 0) + int(valores.get(ESTADO_VACIO, 0) or 0),
        }
        for slug, valores in saldos.items()
    }


def _aplicar_delta(saldos, slug, delta):
    saldos.setdefault(slug, _saldos_vacios())
    for estado in ESTADOS:
        saldos[slug][estado] += int(delta.get(estado, 0) or 0)


def _validar_saldos_no_negativos(saldos, fecha=None):
    contexto = f" del {fecha}" if fecha else ""
    for slug, valores in saldos.items():
        for estado in ESTADOS:
            if valores[estado] < 0:
                raise ValidationError(
                    {
                        "cantidad": (
                            f"Inventario insuficiente de {estado.lower()} para {slug}{contexto}: "
                            f"el movimiento dejaría {valores[estado]} cilindros."
                        )
                    }
                )


# ---------------------------------------------------------------------------
# Cálculo de inventarios (continuidad diaria)
# ---------------------------------------------------------------------------

def _movimientos_de_dia(fecha):
    return list(
        MovimientoInventario.objects.filter(fecha=fecha)
        .select_related("categoria")
        .order_by("fecha_hora", "pk")
    )


def _cadena_saldos(fecha):
    """Calcula cierres e iniciales efectivos hasta la fecha indicada.

    Un movimiento marcado como `es_inicial` NO se suma: establece el saldo
    inicial de ese día para su categoría y estado. El resto de operaciones se
    aplica sobre ese inicial, preservando la continuidad posterior.
    """
    categorias = obtener_categorias()
    estado_actual = {c.slug: _saldos_vacios() for c in categorias}

    fechas = set(
        MovimientoInventario.objects.filter(fecha__lte=fecha).values_list("fecha", flat=True)
    )
    fechas.update(
        InventarioDiario.objects.filter(fecha__lte=fecha).values_list("fecha", flat=True)
    )

    por_dia = {}
    inicios_por_dia = {}
    for dia in sorted(f for f in fechas if f is not None and f <= fecha):
        movimientos = _movimientos_de_dia(dia)

        for movimiento in movimientos:
            if movimiento.es_inicial:
                saldos = estado_actual.setdefault(movimiento.categoria.slug, _saldos_vacios())
                saldos[movimiento.estado] = int(movimiento.cantidad)
        inicios_por_dia[dia] = _copiar_saldos(estado_actual)

        for movimiento in movimientos:
            if movimiento.es_inicial:
                continue
            _aplicar_delta(
                estado_actual,
                movimiento.categoria.slug,
                deltas_para_movimiento(movimiento),
            )
        por_dia[dia] = _copiar_saldos(estado_actual)

    return por_dia, inicios_por_dia, estado_actual


def saldos_para_fecha(fecha):
    """Saldos por categoría y estado al cierre de la fecha indicada."""
    por_dia, _inicios, estado_actual = _cadena_saldos(fecha)
    return _con_totales(por_dia.get(fecha, estado_actual))


def saldos_iniciales_para_fecha(fecha):
    """Saldos iniciales efectivos del día (con declaraciones de inicial)."""
    _por_dia, inicios, estado_actual = _cadena_saldos(fecha)
    return _con_totales(inicios.get(fecha, estado_actual))


def finales_para_fecha(fecha):
    """Finales planos por categoría (LLENO + VACIO), por compatibilidad de API."""
    return {
        slug: int(valores["TOTAL"])
        for slug, valores in saldos_para_fecha(fecha).items()
    }


def detalle_inventario(fecha=None):
    """Detalle del día: inicial, operaciones y final por categoría y estado."""
    fecha = fecha or timezone.localdate()
    movimientos = _movimientos_de_dia(fecha)
    saldos_iniciales = saldos_iniciales_para_fecha(fecha)
    saldos_finales = saldos_para_fecha(fecha)

    filas = []
    for categoria in obtener_categorias():
        slug = categoria.slug
        inicial = saldos_iniciales.get(slug, {"LLENO": 0, "VACIO": 0, "TOTAL": 0})
        final = saldos_finales.get(slug, {"LLENO": 0, "VACIO": 0, "TOTAL": 0})

        deltas = [
            deltas_para_movimiento(m)
            for m in movimientos
            if m.categoria_id == categoria.id and not m.es_inicial
        ]
        por_tipo = lambda tipo: [m for m in movimientos if m.categoria_id == categoria.id and m.tipo == tipo]

        filas.append(
            {
                "categoria": slug,
                "nombre": categoria.nombre,
                # Campos históricos (se mantienen igual que antes).
                "inicial": int(inicial["TOTAL"]),
                "compras": sum(m.cantidad for m in por_tipo(TIPO_COMPRA)),
                "ventas": sum(m.cantidad for m in por_tipo(TIPO_VENTA)),
                "mermas": sum(m.cantidad for m in por_tipo(TIPO_MERMA)),
                "final": int(final["TOTAL"]),
                # Nuevos campos de bodega.
                "inicial_lleno": int(inicial[ESTADO_LLENO]),
                "inicial_vacio": int(inicial[ESTADO_VACIO]),
                "final_lleno": int(final[ESTADO_LLENO]),
                "final_vacio": int(final[ESTADO_VACIO]),
                "devoluciones": sum(m.cantidad for m in por_tipo(TIPO_DEVOLUCION)),
                "intercambios": sum(m.cantidad for m in por_tipo(TIPO_INTERCAMBIO)),
                "canjes": sum(m.cantidad for m in por_tipo(TIPO_CANJE)),
                "entradas": sum(max(d[ESTADO_LLENO], 0) + max(d[ESTADO_VACIO], 0) for d in deltas),
                "salidas": sum(max(-d[ESTADO_LLENO], 0) + max(-d[ESTADO_VACIO], 0) for d in deltas),
                "entradas_lleno": sum(max(d[ESTADO_LLENO], 0) for d in deltas),
                "entradas_vacio": sum(max(d[ESTADO_VACIO], 0) for d in deltas),
                "salidas_lleno": sum(max(-d[ESTADO_LLENO], 0) for d in deltas),
                "salidas_vacio": sum(max(-d[ESTADO_VACIO], 0) for d in deltas),
                "recuperaciones": sum(
                    m.recuperacion
                    for m in movimientos
                    if m.categoria_id == categoria.id and m.tipo in TIPOS_CON_RECUPERACION
                ),
            }
        )

    resumen = {campo: sum(fila[campo] for fila in filas) for campo in CAMPOS_RESUMEN}
    inventario = InventarioDiario.objects.filter(fecha=fecha).first()
    return {
        "fecha": fecha,
        "estado": inventario.estado if inventario else InventarioDiario.Estado.ABIERTA,
        "inventario": resumen,
        "categorias": filas,
        "saldos": saldos_finales,
        "saldos_iniciales": saldos_iniciales,
        # La UI de diferencias lo consume; sin él siempre mostraba 0.
        "conteo_fisico": (getattr(inventario, "conteo_fisico", None) or {}) if inventario else {},
    }


# ---------------------------------------------------------------------------
# Registro de movimientos
# ---------------------------------------------------------------------------

@transaction.atomic
def registrar_movimiento(
    *,
    fecha=None,
    tipo=None,
    categoria=None,
    cantidad=None,
    usuario=None,
    motivo="",
    observaciones="",
    estado=None,
    recuperacion=0,
    estado_recuperacion=None,
    bodega=None,
    es_inicial=False,
):
    """Registra una operación de bodega de forma atómica."""
    fecha = fecha or timezone.localdate()
    datos = normalizar_datos_movimiento(
        tipo=tipo,
        cantidad=cantidad,
        estado=estado,
        recuperacion=recuperacion,
        estado_recuperacion=estado_recuperacion,
    )

    categoria_obj = _resolver_categoria(categoria)
    if categoria_obj is None:
        raise ValidationError({"categoria": f"La categoría {categoria} no existe."})

    bodega_obj = _resolver_bodega(bodega)
    if bodega and bodega_obj is None:
        raise ValidationError({"bodega": f"La bodega {bodega} no existe."})

    if datos["tipo"] == TIPO_MERMA and not (motivo or "").strip():
        raise ValidationError({"motivo": "El motivo de la merma es obligatorio."})

    inventario, creado = InventarioDiario.objects.get_or_create(
        fecha=fecha,
        defaults={
            "usuario": usuario,
            "estado": InventarioDiario.Estado.ABIERTA,
        },
    )
    if not creado and inventario.estado == InventarioDiario.Estado.CERRADA:
        raise ValidationError(
            {"fecha": "La jornada de esta fecha está cerrada; no se pueden registrar movimientos."}
        )

    delta = calcular_deltas(
        datos["tipo"],
        datos["estado"],
        datos["cantidad"],
        datos["recuperacion"],
        datos["estado_recuperacion"],
    )
    saldos_proyectados = _copiar_saldos(saldos_para_fecha(fecha))
    if es_inicial:
        saldos_proyectados.setdefault(categoria_obj.slug, _saldos_vacios())[datos["estado"]] = datos["cantidad"]
        delta = {ESTADO_LLENO: 0, ESTADO_VACIO: 0}
    else:
        _aplicar_delta(saldos_proyectados, categoria_obj.slug, delta)
        _validar_saldos_no_negativos(saldos_proyectados, fecha=fecha)

    movimiento = MovimientoInventario.objects.create(
        fecha=fecha,
        tipo=datos["tipo"],
        categoria=categoria_obj,
        bodega=bodega_obj,
        es_inicial=es_inicial,
        cantidad=datos["cantidad"],
        estado=datos["estado"],
        recuperacion=datos["recuperacion"],
        estado_recuperacion=datos["estado_recuperacion"],
        usuario=usuario,
        motivo=motivo or "",
        observaciones=observaciones or "",
    )

    saldos = saldos_para_fecha(fecha)
    finales = {slug: int(valores["TOTAL"]) for slug, valores in saldos.items()}
    inventario.finales = finales
    inventario.saldos = saldos
    inventario.save(update_fields=["finales", "saldos"])

    registrar_auditoria(
        usuario=usuario,
        accion=f"REGISTRO_{datos['tipo']}",
        entidad="MOVIMIENTO",
        entidad_id=movimiento.pk,
        detalle={
            "movimiento_id": movimiento.pk,
            "fecha": str(fecha),
            "tipo": datos["tipo"],
            "categoria": categoria_obj.slug,
            "bodega": bodega_obj.nombre if bodega_obj else None,
            "cantidad": datos["cantidad"],
            "es_inicial": es_inicial,
            "estado": datos["estado"],
            "recuperacion": datos["recuperacion"],
            "estado_recuperacion": datos["estado_recuperacion"],
            "deltas": delta,
            "motivo": motivo or "",
            "observaciones": observaciones or "",
        },
    )
    if datos["tipo"] == TIPO_ENTRADA and not es_inicial:
        # Una entrada distinta del inventario inicial representa cilindros que
        # vuelven desde un camión a la bodega (descarga).
        from gamificacion.services import registrar_evento_operativo

        registrar_evento_operativo(
            usuario,
            tipo="CAMION_DESCARGA",
            origen_tipo="MOVIMIENTO",
            origen_id=movimiento.pk,
            fecha=fecha,
            descripcion="Descarga de camión registrada en bodega.",
        )
    return movimiento


# ---------------------------------------------------------------------------
# Registro rápido de jornada (formulario único)
# ---------------------------------------------------------------------------

@transaction.atomic
def registrar_jornada_rapida(*, fecha=None, estado=None, filas=None, usuario=None, observaciones=""):
    """Registra en una sola transacción el inicial, compras, ventas y mermas.

    Cada concepto se convierte en movimientos independientes y auditables. El
    inventario inicial se marca con `es_inicial`: establece el saldo inicial
    del día en lugar de sumarlo, y el final de este día sigue siendo el inicial
    del siguiente.
    """
    fecha = fecha or timezone.localdate()
    estado = _resolver_estado(estado, ESTADO_LLENO)
    filas = filas or []

    if estado == ESTADO_VACIO and any(int(f.get("ventas", 0) or 0) > 0 for f in filas):
        raise ValidationError(
            {"ventas": "Las ventas siempre se registran sobre cilindros LLENOS. Cambia el estado."}
        )

    movimientos = []
    resumen = {"entradas": 0, "compras": 0, "ventas": 0, "mermas": 0}

    for fila in filas:
        categoria_obj = _resolver_categoria(fila.get("categoria"))
        if categoria_obj is None:
            raise ValidationError({"categoria": f"La categoría {fila.get('categoria')} no existe."})

        conceptos = (
            (TIPO_ENTRADA, fila.get("inicial", 0), "Inventario inicial · registro rápido"),
            (TIPO_COMPRA, fila.get("compras", 0), "Compra · registro rápido"),
            (TIPO_VENTA, fila.get("ventas", 0), "Venta · registro rápido"),
            (TIPO_MERMA, fila.get("mermas", 0), "Merma · registro rápido"),
        )
        for tipo, valor, detalle in conceptos:
            cantidad = int(valor or 0)
            if cantidad <= 0:
                continue
            observaciones_finales = f"{detalle}. {observaciones}".strip()
            # Idempotencia: un reintento o doble clic actualiza la fila existente
            # en vez de duplicar compras/ventas y corromper el saldo.
            anterior = MovimientoInventario.objects.filter(
                fecha=fecha,
                tipo=tipo,
                categoria=categoria_obj,
                estado=estado,
                observaciones__startswith=detalle,
            ).first()
            if anterior:
                movimiento = editar_movimiento(
                    anterior.pk,
                    cantidad=cantidad,
                    motivo=detalle if tipo == TIPO_MERMA else "",
                    observaciones=observaciones_finales,
                    usuario_admin=usuario,
                )
            else:
                movimiento = registrar_movimiento(
                    fecha=fecha,
                    tipo=tipo,
                    categoria=categoria_obj.slug,
                    cantidad=cantidad,
                    estado=estado,
                    usuario=usuario,
                    es_inicial=(tipo == TIPO_ENTRADA),
                    motivo=detalle if tipo == TIPO_MERMA else "",
                    observaciones=observaciones_finales,
                )
                if tipo == TIPO_ENTRADA and detalle == "Inventario inicial · registro rápido":
                    from gamificacion.services import registrar_inventario_inicial

                    registrar_inventario_inicial(usuario, movimiento)
            movimientos.append(movimiento)
            clave = {
                TIPO_ENTRADA: "entradas",
                TIPO_COMPRA: "compras",
                TIPO_VENTA: "ventas",
                TIPO_MERMA: "mermas",
            }[tipo]
            resumen[clave] += cantidad

    registrar_auditoria(
        usuario=usuario,
        accion="REGISTRO_JORNADA_RAPIDA",
        entidad="INVENTARIO",
        entidad_id=None,
        detalle={
            "fecha": str(fecha),
            "estado": estado,
            "resumen": resumen,
            "movimientos": [m.pk for m in movimientos],
            "observaciones": observaciones or "",
        },
    )
    return {"movimientos": movimientos, "resumen": resumen, "fecha": fecha, "estado": estado}


# ---------------------------------------------------------------------------
# Salidas de camiones dentro del conteo
# ---------------------------------------------------------------------------

def _sincronizar_salidas_conteo(conteo):
    """La columna salidas del conteo always refleja la suma de sus camiones."""
    total = sum(int(s.cantidad or 0) for s in conteo.salidas_camiones.all())
    if conteo.salidas_manana != total:
        conteo.salidas_manana = total
        conteo.save(update_fields=["salidas_manana"])


@transaction.atomic
def agregar_salida_camion(*, conteo_id, camion_id, cantidad=1, hora=None, observaciones="", usuario=None):
    conteo = get_object_or_404(ConteoBodega, pk=conteo_id)
    camion = Camion.objects.filter(
        pk=camion_id,
        activo=True,
        estado=Camion.Estado.OPERATIVO,
    ).first()
    if camion is None:
        existe = Camion.objects.filter(pk=camion_id).first()
        if existe and existe.estado == Camion.Estado.PANA:
            raise ValidationError({"camion": "El camión está en pana y no puede salir a terreno."})
        if existe and existe.estado != Camion.Estado.OPERATIVO:
            raise ValidationError(
                {"camion": f"El camión está {existe.get_estado_display().lower()} y no puede salir a terreno."}
            )
        raise ValidationError({"camion": "El camión no existe o está inactivo."})

    cantidad = int(cantidad or 0)
    if cantidad <= 0:
        raise ValidationError({"cantidad": "La cantidad debe ser mayor a cero."})

    salida = SalidaCamion.objects.create(
        conteo=conteo,
        camion=camion,
        cantidad=cantidad,
        hora=hora,
        observaciones=observaciones or "",
        usuario=usuario,
    )
    _sincronizar_salidas_conteo(conteo)
    registrar_auditoria(
        usuario=usuario,
        accion="AGREGAR_SALIDA_CAMION",
        entidad="SALIDA_CAMION",
        entidad_id=salida.pk,
        detalle={
            "conteo_id": conteo.pk,
            "fecha": str(conteo.fecha),
            "categoria": conteo.categoria.slug if conteo.categoria_id else None,
            "camion": camion.patente,
            "cantidad": cantidad,
            "hora": str(hora) if hora else None,
        },
    )
    from gamificacion.services import registrar_evento_operativo

    registrar_evento_operativo(
        usuario,
        tipo="CAMION_RECARGA",
        origen_tipo="SALIDA_CAMION",
        origen_id=salida.pk,
        fecha=conteo.fecha,
        descripcion=f"Recarga del camión {camion.patente} registrada.",
    )
    return salida


@transaction.atomic
def eliminar_salida_camion(salida_id, *, usuario_admin=None):
    salida = get_object_or_404(SalidaCamion, pk=salida_id)
    conteo = salida.conteo
    detalle = {
        "conteo_id": conteo.pk,
        "camion": salida.camion.patente if salida.camion_id else None,
        "cantidad": salida.cantidad,
    }
    salida.delete()
    _sincronizar_salidas_conteo(conteo)
    registrar_auditoria(
        usuario=usuario_admin,
        accion="ELIMINAR_SALIDA_CAMION",
        entidad="SALIDA_CAMION",
        entidad_id=salida_id,
        detalle=detalle,
    )
    return {"eliminado": True, "salida_id": salida_id}


# ---------------------------------------------------------------------------
# Consultas de historial
# ---------------------------------------------------------------------------

def historial_movimientos(
    *,
    fecha=None,
    tipo=None,
    categoria=None,
    usuario=None,
    estado=None,
    bodega=None,
    solo_validados=False,
):
    queryset = MovimientoInventario.objects.select_related("categoria", "usuario", "bodega").all()
    fecha = fecha_o_none(fecha)
    if fecha:
        queryset = queryset.filter(fecha=fecha)
    if tipo:
        queryset = queryset.filter(tipo=tipo)
    if categoria:
        queryset = queryset.filter(categoria__slug=categoria)
    if usuario:
        queryset = queryset.filter(usuario_id=usuario.id)
    if bodega:
        queryset = queryset.filter(bodega_id=bodega.id)
    if estado:
        queryset = queryset.filter(estado=estado)
    if solo_validados:
        queryset = queryset.filter(validado=True)
    return queryset.order_by("-fecha_hora", "-pk")


# ---------------------------------------------------------------------------
# Correcciones y auditoría
# ---------------------------------------------------------------------------

def recalcular_inventarios(fecha_desde):
    """Recalcula snapshots planos y por estado a partir de la fecha indicada."""
    fechas = set(
        MovimientoInventario.objects.filter(fecha__gte=fecha_desde).values_list("fecha", flat=True)
    )
    fechas.update(
        InventarioDiario.objects.filter(fecha__gte=fecha_desde).values_list("fecha", flat=True)
    )
    recalculados = []
    for dia in sorted(f for f in fechas if f is not None):
        inventario = InventarioDiario.objects.filter(fecha=dia).first()
        if inventario is None:
            continue
        final = finales_para_fecha(dia)
        saldos = saldos_para_fecha(dia)
        if inventario.finales != final or inventario.saldos != saldos:
            inventario.finales = final
            inventario.saldos = saldos
            inventario.save(update_fields=["finales", "saldos"])
        recalculados.append(dia)
    return recalculados


def _validar_saldos_desde(fecha_desde):
    """Comprueba que ninguna jornada desde `fecha_desde` quede en negativo."""
    saldos = saldos_para_fecha(fecha_desde - UN_DIA)
    fechas = MovimientoInventario.objects.filter(fecha__gte=fecha_desde).values_list(
        "fecha", flat=True
    )
    for dia in sorted(set(fechas)):
        movimientos = _movimientos_de_dia(dia)
        for movimiento in movimientos:
            if movimiento.es_inicial:
                saldos.setdefault(movimiento.categoria.slug, _saldos_vacios())[movimiento.estado] = int(movimiento.cantidad)
                continue
            _aplicar_delta(saldos, movimiento.categoria.slug, deltas_para_movimiento(movimiento))
            _validar_saldos_no_negativos(saldos, fecha=dia)


def _serializar_movimiento_para_auditoria(movimiento):
    return {
        "fecha": str(movimiento.fecha),
        "tipo": movimiento.tipo,
        "categoria": movimiento.categoria.slug,
        "bodega": movimiento.bodega.nombre if movimiento.bodega_id else None,
        "cantidad": movimiento.cantidad,
        "es_inicial": movimiento.es_inicial,
        "estado": movimiento.estado,
        "recuperacion": movimiento.recuperacion,
        "estado_recuperacion": movimiento.estado_recuperacion,
        "motivo": movimiento.motivo,
        "observaciones": movimiento.observaciones,
    }


@transaction.atomic
def editar_movimiento(
    movimiento_id,
    *,
    fecha=None,
    tipo=None,
    categoria=None,
    cantidad=None,
    motivo=None,
    observaciones=None,
    estado=None,
    recuperacion=None,
    estado_recuperacion=None,
    bodega=None,
    usuario_admin=None,
):
    """Corrige un movimiento y recalcula los inventarios posteriores.

    No crea nuevos movimientos ni recompensas: la misma fila se actualiza y
    `validado` se conserva, evitando duplicados de gamificación.
    """
    movimiento = get_object_or_404(MovimientoInventario, pk=movimiento_id)
    fecha_original = movimiento.fecha
    antes = _serializar_movimiento_para_auditoria(movimiento)

    datos = normalizar_datos_movimiento(
        tipo=tipo if tipo is not None else movimiento.tipo,
        cantidad=cantidad if cantidad is not None else movimiento.cantidad,
        estado=estado if estado is not None else movimiento.estado,
        recuperacion=recuperacion if recuperacion is not None else movimiento.recuperacion,
        estado_recuperacion=(
            estado_recuperacion if estado_recuperacion is not None else movimiento.estado_recuperacion
        ),
    )
    motivo_final = movimiento.motivo if motivo is None else (motivo or "")
    observaciones_final = movimiento.observaciones if observaciones is None else (observaciones or "")
    if datos["tipo"] == TIPO_MERMA and not motivo_final.strip():
        raise ValidationError({"motivo": "El motivo de la merma es obligatorio."})

    categoria_obj = _resolver_categoria(categoria) if categoria else movimiento.categoria
    if categoria_obj is None:
        raise ValidationError({"categoria": f"La categoría {categoria} no existe."})

    if bodega is None:
        bodega_obj = movimiento.bodega
    else:
        bodega_obj = _resolver_bodega(bodega)
        if bodega != "" and bodega_obj is None:
            raise ValidationError({"bodega": f"La bodega {bodega} no existe."})

    movimiento.fecha = fecha or movimiento.fecha
    movimiento.tipo = datos["tipo"]
    movimiento.cantidad = datos["cantidad"]
    movimiento.estado = datos["estado"]
    movimiento.recuperacion = datos["recuperacion"]
    movimiento.estado_recuperacion = datos["estado_recuperacion"]
    movimiento.categoria = categoria_obj
    movimiento.bodega = bodega_obj
    movimiento.motivo = motivo_final
    movimiento.observaciones = observaciones_final
    movimiento.save(
        update_fields=[
            "fecha",
            "tipo",
            "categoria",
            "bodega",
            "cantidad",
            "estado",
            "recuperacion",
            "estado_recuperacion",
            "motivo",
            "observaciones",
        ]
    )

    fecha_desde = min(fecha_original, movimiento.fecha)
    _validar_saldos_desde(fecha_desde)

    registrar_auditoria(
        usuario=usuario_admin,
        accion="EDITAR_MOVIMIENTO",
        entidad="MOVIMIENTO",
        entidad_id=movimiento.pk,
        detalle={
            "antes": antes,
            "despues": _serializar_movimiento_para_auditoria(movimiento),
        },
    )
    recalcular_inventarios(fecha_desde)
    return movimiento


@transaction.atomic
def eliminar_movimiento(movimiento_id, *, usuario_admin=None):
    """Elimina un movimiento autorizado y recalcula los inventarios afectados."""
    movimiento = get_object_or_404(MovimientoInventario, pk=movimiento_id)
    fecha = movimiento.fecha
    detalle = _serializar_movimiento_para_auditoria(movimiento)
    movimiento.delete()

    _validar_saldos_desde(fecha)
    registrar_auditoria(
        usuario=usuario_admin,
        accion="ELIMINAR_MOVIMIENTO",
        entidad="MOVIMIENTO",
        entidad_id=movimiento_id,
        detalle={"movimiento": detalle},
    )
    recalcular_inventarios(fecha)
    return {"eliminado": True, "movimiento_id": movimiento_id}


# ---------------------------------------------------------------------------
# Cierre de jornada / conteo físico
# ---------------------------------------------------------------------------

def _normalizar_conteo_fisico(conteo):
    """Acepta `{slug: {LLENO, VACIO}}` o `{slug: total_lleno}` (formato legado)."""
    normalizado = {}
    for slug, valores in (conteo or {}).items():
        clave = str(slug).upper()
        if isinstance(valores, dict):
            lleno = int(valores.get("LLENO", valores.get("lleno", 0)) or 0)
            vacio = int(valores.get("VACIO", valores.get("vacio", 0)) or 0)
        else:
            lleno = int(valores or 0)
            vacio = 0
        if lleno < 0 or vacio < 0:
            raise ValidationError(
                {"conteo_fisico": f"El conteo físico de {clave} no puede ser negativo."}
            )
        normalizado[clave] = {ESTADO_LLENO: lleno, ESTADO_VACIO: vacio}
    return normalizado


def comparar_conteo_fisico(saldos, conteo_fisico):
    """Devuelve las diferencias lleno/vacío entre saldo calculado y conteo físico."""
    diferencias = {}
    for slug, conteo in _normalizar_conteo_fisico(conteo_fisico).items():
        saldo = saldos.get(slug, {"LLENO": 0, "VACIO": 0})
        diff = {
            ESTADO_LLENO: int(conteo[ESTADO_LLENO]) - int(saldo.get(ESTADO_LLENO, 0) or 0),
            ESTADO_VACIO: int(conteo[ESTADO_VACIO]) - int(saldo.get(ESTADO_VACIO, 0) or 0),
        }
        if diff[ESTADO_LLENO] or diff[ESTADO_VACIO]:
            diferencias[slug] = diff
    return diferencias


@transaction.atomic
def cerrar_jornada(fecha=None, usuario=None, observaciones="", conteo_fisico=None):
    """Cierra la jornada y registra el conteo físico declarado por el operario."""
    fecha = fecha or timezone.localdate()
    inventario = InventarioDiario.objects.filter(fecha=fecha).first()
    if inventario is None:
        inventario = InventarioDiario.objects.create(
            fecha=fecha,
            usuario=usuario,
            estado=InventarioDiario.Estado.ABIERTA,
            observaciones=observaciones or "",
        )
    if inventario.estado == InventarioDiario.Estado.CERRADA:
        raise ValidationError({"estado": "La jornada ya se encuentra cerrada."})

    saldos = saldos_para_fecha(fecha)
    finales = {slug: int(valores["TOTAL"]) for slug, valores in saldos.items()}
    resumen = detalle_inventario(fecha)
    if any(
        valores[ESTADO_LLENO] < 0 or valores[ESTADO_VACIO] < 0
        for valores in saldos.values()
    ):
        raise ValidationError({"estado": "El inventario final no puede ser negativo."})

    conteo = _normalizar_conteo_fisico(conteo_fisico)
    diferencias = comparar_conteo_fisico(saldos, conteo)

    inventario.estado = InventarioDiario.Estado.CERRADA
    inventario.finales = finales
    inventario.saldos = saldos
    inventario.conteo_fisico = conteo
    inventario.cerrado_en = timezone.now()
    inventario.observaciones = observaciones or inventario.observaciones
    inventario.save(
        update_fields=["estado", "finales", "saldos", "conteo_fisico", "cerrado_en", "observaciones"]
    )

    registrar_auditoria(
        usuario=usuario,
        accion="CERRAR_JORNADA",
        entidad="INVENTARIO",
        entidad_id=inventario.pk,
        detalle={
            "fecha": str(fecha),
            "finales": finales,
            "saldos": saldos,
            "conteo_fisico": conteo,
            "diferencias": diferencias,
            "resumen": resumen["inventario"],
        },
        resultado="CON_DIFERENCIAS" if diferencias else "EXITOSO",
    )
    return inventario


# ---------------------------------------------------------------------------
# Solicitudes de ajuste (sin edición directa del histórico)
# ---------------------------------------------------------------------------

CAMPOS_AJUSTE_PERMITIDOS = {
    "fecha",
    "tipo",
    "categoria",
    "cantidad",
    "estado",
    "recuperacion",
    "estado_recuperacion",
    "motivo",
    "observaciones",
}


@transaction.atomic
def solicitar_ajuste(movimiento, solicitante, cambios, motivo):
    """Registra una petición de corrección sin alterar el movimiento."""
    motivo = str(motivo or "").strip()
    if not motivo:
        raise ValidationError({"motivo": "El motivo de la solicitud es obligatorio."})
    if not isinstance(cambios, dict) or not cambios:
        raise ValidationError({"cambios": "Se requiere al menos un campo a ajustar."})
    desconocidos = set(cambios) - CAMPOS_AJUSTE_PERMITIDOS
    if desconocidos:
        raise ValidationError(
            {"cambios": f"Campos no permitidos: {', '.join(sorted(desconocidos))}."}
        )

    solicitud = SolicitudAjuste.objects.create(
        movimiento=movimiento,
        solicitante=solicitante,
        cambios=cambios,
        motivo=motivo,
    )
    registrar_auditoria(
        usuario=solicitante,
        accion="SOLICITAR_AJUSTE",
        entidad="MOVIMIENTO",
        entidad_id=movimiento.pk,
        detalle={
            "solicitud_id": solicitud.pk,
            "cambios": cambios,
            "motivo": motivo,
        },
    )
    return solicitud


@transaction.atomic
def resolver_ajuste(solicitud, administrador, aceptada, observaciones=""):
    """Cierra una solicitud de ajuste; no modifica el histórico por sí sola."""
    from users.services import es_administrador

    if not es_administrador(administrador):
        raise ValidationError(
            {"administrador": "Solo un administrador puede resolver solicitudes."}
        )
    solicitud = SolicitudAjuste.objects.select_for_update().get(pk=solicitud.pk)
    if solicitud.estado != SolicitudAjuste.Estado.PENDIENTE:
        raise ValidationError({"estado": "La solicitud ya fue resuelta."})

    # Aceptar un ajuste debe aplicar efectivamente la corrección propuesta.
    permitidos = {"cantidad", "estado", "motivo", "observaciones", "recuperacion"}
    no_permitidos = set(solicitud.cambios or {}) - permitidos
    if no_permitidos:
        raise ValidationError(
            {"cambios": f"Campos no permitidos en el ajuste: {', '.join(sorted(no_permitidos))}."}
        )
    if aceptada and solicitud.cambios:
        cambios = {
            clave: valor
            for clave, valor in solicitud.cambios.items()
            if valor is not None and valor != ""
        }
        if "cantidad" in cambios:
            try:
                cambios["cantidad"] = int(cambios["cantidad"])
            except (TypeError, ValueError):
                raise ValidationError({"cambios": "La cantidad debe ser un número entero."})
            if cambios["cantidad"] <= 0:
                raise ValidationError({"cambios": "La cantidad debe ser mayor a cero."})
        if cambios:
            editar_movimiento(solicitud.movimiento_id, usuario_admin=administrador, **cambios)

    solicitud.estado = (
        SolicitudAjuste.Estado.RESUELTA if aceptada else SolicitudAjuste.Estado.RECHAZADA
    )
    solicitud.resuelta_por = administrador
    solicitud.fecha_resolucion = timezone.now()
    solicitud.observaciones_resolucion = observaciones or ""
    solicitud.save(
        update_fields=[
            "estado",
            "resuelta_por",
            "fecha_resolucion",
            "observaciones_resolucion",
        ]
    )
    registrar_auditoria(
        usuario=administrador,
        accion="RESOLVER_AJUSTE",
        entidad="MOVIMIENTO",
        entidad_id=solicitud.movimiento_id,
        detalle={
            "solicitud_id": solicitud.pk,
            "estado": solicitud.estado,
            "observaciones": solicitud.observaciones_resolucion,
        },
    )
    return solicitud
