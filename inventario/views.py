import logging
from datetime import date as _date

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.shortcuts import get_object_or_404

from auditoria.services import registrar_auditoria
from config.params import fecha_o_none, id_o_none
from gamificacion import services as servicios_gamificacion
from inventario import services
from inventario.models import (
    Bodega,
    CategoriaCilindro,
    ConteoBodega,
    SalidaCamion,
    InventarioDiario,
    MovimientoInventario,
    SolicitudAjuste,
)
from users.models import User
from users.permissions import IsAdministrador, PuedeAcceder, PuedeValidarMovimiento
logger = logging.getLogger(__name__)


def _error_servicio(exc, mensaje):
    """Convierte errores de validación en 400; los demás se registran y son 500."""
    if isinstance(exc, DjangoValidationError):
        detalle = getattr(exc, "message_dict", None) or "; ".join(exc.messages)
        return Response({"detalle": detalle}, status=status.HTTP_400_BAD_REQUEST)
    logger.exception("Error inesperado al %s", mensaje)
    return Response({"detalle": mensaje}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


from inventario.serializers import (
    BodegaSerializer,
    CategoriaCilindroSerializer,
    ConteoBodegaLoteSerializer,
    ConteoBodegaSerializer,
    CerrarJornadaSerializer,
    InventarioDiarioSerializer,
    MovimientoInventarioCreateSerializer,
    MovimientoInventarioSerializer,
    RegistroJornadaRapidoSerializer,
    SalidaCamionCreateSerializer,
    SalidaCamionSerializer,
    SolicitarAjusteSerializer,
    SolicitudAjusteSerializer,
)


class CategoriaCilindroListView(generics.ListAPIView):
    """Listado de categorías de cilindros."""

    serializer_class = CategoriaCilindroSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        return CategoriaCilindro.objects.filter(activo=True).order_by("orden", "nombre")


class BodegaListCreateView(generics.ListCreateAPIView):
    """Catálogo de bodegas. Solo administradores pueden crearlas."""

    serializer_class = BodegaSerializer

    def get_permissions(self):
        if self.request.method == "GET":
            return [PuedeAcceder()]
        return [IsAdministrador()]

    def get_queryset(self):
        return Bodega.objects.all().order_by("nombre")

    def perform_create(self, serializer):
        bodega = serializer.save()
        registrar_auditoria(
            usuario=self.request.user,
            accion="CREAR_BODEGA",
            entidad="BODEGA",
            entidad_id=bodega.pk,
            detalle={
                "nombre": bodega.nombre,
                "codigo": bodega.codigo,
                "direccion": bodega.direccion,
                "activa": bodega.activa,
            },
        )


class BodegaDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Detalle y mantenimiento de una bodega (solo administradores)."""

    serializer_class = BodegaSerializer
    queryset = Bodega.objects.all()
    permission_classes = [IsAdministrador]

    def perform_update(self, serializer):
        bodega = serializer.save()
        registrar_auditoria(
            usuario=self.request.user,
            accion="EDITAR_BODEGA",
            entidad="BODEGA",
            entidad_id=bodega.pk,
            detalle={
                "nombre": bodega.nombre,
                "codigo": bodega.codigo,
                "activa": bodega.activa,
            },
        )

    def perform_destroy(self, instance):
        datos = {"nombre": instance.nombre, "codigo": instance.codigo}
        pk = instance.pk
        instance.delete()
        registrar_auditoria(
            usuario=self.request.user,
            accion="ELIMINAR_BODEGA",
            entidad="BODEGA",
            entidad_id=pk,
            detalle=datos,
        )


class ConteoSalidaCamionCreateView(APIView):
    """Agrega salidas de camiones a un conteo por categoría."""

    permission_classes = [PuedeAcceder]

    def post(self, request, conteo_id):
        serializer = SalidaCamionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        try:
            salida = services.agregar_salida_camion(
                conteo_id=conteo_id,
                camion_id=datos["camion"].pk,
                cantidad=datos.get("cantidad", 1),
                hora=datos.get("hora"),
                observaciones=datos.get("observaciones") or "",
                usuario=request.user,
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(SalidaCamionSerializer(salida).data, status=status.HTTP_201_CREATED)


class SalidaCamionDeleteView(APIView):
    """Elimina una salida de camión (solo administradores)."""

    permission_classes = [IsAdministrador]

    def delete(self, request, pk):
        respuesta = services.eliminar_salida_camion(pk, usuario_admin=request.user)
        return Response(respuesta, status=status.HTTP_200_OK)


class ResumenSalidasCamionesView(APIView):
    """Totales en terreno por camión, derivados de salidas reales."""

    permission_classes = [PuedeAcceder]

    def get(self, request):
        fecha_str = request.query_params.get("fecha")
        try:
            fecha = _date.fromisoformat(fecha_str) if fecha_str else None
        except ValueError:
            return Response(
                {"detalle": "La fecha debe tener formato ISO YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        queryset = SalidaCamion.objects.select_related("camion", "conteo__categoria").all()
        if fecha:
            queryset = queryset.filter(conteo__fecha=fecha)

        resumen = {}
        for salida in queryset:
            if salida.camion_id is None:
                continue
            camion = salida.camion
            item = resumen.setdefault(
                camion.pk,
                {
                    "camion_id": camion.pk,
                    "patente": camion.patente,
                    "estado": camion.estado,
                    "estado_display": camion.get_estado_display(),
                    "total": 0,
                    "categorias": {},
                    "salidas": 0,
                },
            )
            cantidad = int(salida.cantidad or 0)
            item["total"] += cantidad
            item["salidas"] += 1
            slug = salida.conteo.categoria.slug if salida.conteo.categoria_id else "SIN_CATEGORIA"
            item["categorias"][slug] = item["categorias"].get(slug, 0) + cantidad

        camiones = sorted(resumen.values(), key=lambda c: (-c["total"], c["patente"]))
        return Response(
            {
                "fecha": fecha,
                "total_general": sum(c["total"] for c in camiones),
                "camiones": camiones,
            },
            status=status.HTTP_200_OK,
        )


class ConteoBodegaListCreateView(generics.ListCreateAPIView):
    """Conteos físicos de bodega. Any authenticated user may register one."""

    serializer_class = ConteoBodegaSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        queryset = ConteoBodega.objects.select_related("usuario", "categoria").all()
        fecha = self.request.query_params.get("fecha")
        if fecha:
            queryset = queryset.filter(fecha=fecha)
        categoria = self.request.query_params.get("categoria")
        if categoria:
            queryset = queryset.filter(categoria__slug=categoria)
        return queryset

    def create(self, request, *args, **kwargs):
        """Acepta un registro suelto o un lote `{fecha, filas}` por categoría."""
        if "filas" not in request.data:
            return super().create(request, *args, **kwargs)

        serializer = ConteoBodegaLoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        fecha = datos.get("fecha") or timezone.localdate()

        try:
            with transaction.atomic():
                conteos = []
                for fila in datos["filas"]:
                    categoria = CategoriaCilindro.objects.filter(slug=fila["categoria"]).first()
                    if categoria is None:
                        raise DjangoValidationError(
                            {"categoria": f"La categoría {fila['categoria']} no existe."}
                        )
                    conteo, _creado = ConteoBodega.objects.update_or_create(
                        fecha=fecha,
                        categoria=categoria,
                        defaults={
                            "salidas_manana": fila.get("salidas_manana", 0),
                            "en_bodega": fila.get("en_bodega", 0),
                            "cambios": fila.get("cambios", 0),
                            "pallets": fila.get("pallets", 0),
                            "camiones_local": fila.get("camiones_local", 0),
                            "observaciones": datos.get("observaciones") or "",
                            "usuario": request.user,
                        },
                    )
                    conteos.append(conteo)
                    servicios_gamificacion.registrar_evento_operativo(
                        request.user,
                        tipo="CONTEO_BODEGA",
                        origen_tipo="CONTEO_BODEGA",
                        origen_id=conteo.pk,
                        fecha=conteo.fecha,
                        descripcion="Conteo de bodega registrado.",
                    )

                registrar_auditoria(
                    usuario=request.user,
                    accion="REGISTRO_CONTEO_BODEGA",
                    entidad="CONTEO_BODEGA",
                    entidad_id=None,
                    detalle={
                        "fecha": str(fecha),
                        "filas": [
                            {
                                "categoria": c.categoria.slug if c.categoria_id else None,
                                "total": c.total,
                            }
                            for c in conteos
                        ],
                        "total_general": sum(c.total for c in conteos),
                    },
                )
        except DjangoValidationError as exc:
            return _error_validacion(exc)

        return Response(
            ConteoBodegaSerializer(conteos, many=True).data,
            status=status.HTTP_201_CREATED,
        )

    def perform_create(self, serializer):
        conteo = serializer.save(usuario=self.request.user)
        registrar_auditoria(
            usuario=self.request.user,
            accion="REGISTRO_CONTEO_BODEGA",
            entidad="CONTEO_BODEGA",
            entidad_id=conteo.pk,
            detalle={
                "fecha": str(conteo.fecha),
                "categoria": conteo.categoria.slug if conteo.categoria_id else None,
                "salidas_manana": conteo.salidas_manana,
                "en_bodega": conteo.en_bodega,
                "cambios": conteo.cambios,
                "pallets": conteo.pallets,
                "camiones_local": conteo.camiones_local,
                "total": conteo.total,
            },
        )
        servicios_gamificacion.registrar_evento_operativo(
            self.request.user,
            tipo="CONTEO_BODEGA",
            origen_tipo="CONTEO_BODEGA",
            origen_id=conteo.pk,
            fecha=conteo.fecha,
            descripcion="Conteo de bodega registrado.",
        )


class ConteoBodegaDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Corrección de conteos: solo administradores."""

    serializer_class = ConteoBodegaSerializer
    queryset = ConteoBodega.objects.all()

    def get_permissions(self):
        if self.request.method == "GET":
            return [PuedeAcceder()]
        return [IsAdministrador()]

    def perform_update(self, serializer):
        conteo = serializer.save()
        registrar_auditoria(
            usuario=self.request.user,
            accion="EDITAR_CONTEO_BODEGA",
            entidad="CONTEO_BODEGA",
            entidad_id=conteo.pk,
            detalle={
                "fecha": str(conteo.fecha),
                "total": conteo.total,
                "cambios": serializer.validated_data,
            },
        )

    def perform_destroy(self, instance):
        datos = {"fecha": str(instance.fecha), "total": instance.total}
        pk = instance.pk
        instance.delete()
        registrar_auditoria(
            usuario=self.request.user,
            accion="ELIMINAR_CONTEO_BODEGA",
            entidad="CONTEO_BODEGA",
            entidad_id=pk,
            detalle=datos,
        )


class InventarioDiarioListView(generics.ListAPIView):
    """Historial de jornadas de inventario."""

    serializer_class = InventarioDiarioSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        queryset = InventarioDiario.objects.select_related("usuario").all()
        fecha = fecha_o_none(self.request.query_params.get("fecha"))
        if fecha:
            queryset = queryset.filter(fecha=fecha)
        return queryset.order_by("-fecha")


class InventarioDelDiaView(APIView):
    """Detalle del inventario diario (resumen por categoría)."""

    permission_classes = [PuedeAcceder]

    def get(self, request):
        fecha_str = request.query_params.get("fecha")
        try:
            fecha = _date.fromisoformat(fecha_str) if fecha_str else timezone.localdate()
        except ValueError:
            return Response(
                {"detalle": "La fecha debe tener formato ISO YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        detalle = services.detalle_inventario(fecha)
        return Response(detalle, status=status.HTTP_200_OK)


class SaldosBodegaView(APIView):
    """Saldos de llenos y vacíos por categoría en una fecha determinada."""

    permission_classes = [PuedeAcceder]

    def get(self, request):
        fecha_str = request.query_params.get("fecha")
        try:
            fecha = _date.fromisoformat(fecha_str) if fecha_str else timezone.localdate()
        except ValueError:
            return Response(
                {"detalle": "La fecha debe tener formato ISO YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {
                "fecha": fecha,
                "saldos": services.saldos_para_fecha(fecha),
                "totales": services.finales_para_fecha(fecha),
            },
            status=status.HTTP_200_OK,
        )


class MovimientoListCreateView(generics.ListCreateAPIView):
    """Listado y registro de movimientos de compras, ventas y mermas."""

    serializer_class = MovimientoInventarioSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        usuario_id = self.request.query_params.get("usuario") or None
        usuario = None
        if usuario_id:
            usuario = User.objects.filter(id=id_o_none(usuario_id)).first()
        bodega_param = self.request.query_params.get("bodega") or None
        bodega = None
        if bodega_param:
            bodega = (
                Bodega.objects.filter(pk=int(bodega_param)).first()
                if str(bodega_param).isdigit()
                else Bodega.objects.filter(codigo__iexact=bodega_param).first()
            )
            if bodega is None:
                return MovimientoInventario.objects.none()
        return services.historial_movimientos(
            fecha=self.request.query_params.get("fecha") or None,
            tipo=self.request.query_params.get("tipo") or None,
            categoria=self.request.query_params.get("categoria") or None,
            estado=self.request.query_params.get("estado") or None,
            bodega=bodega,
            usuario=usuario,
            solo_validados=self.request.query_params.get("validado") == "true",
        ).select_related("categoria", "usuario")

    def get_serializer_class(self):
        if self.request and getattr(self.request, "method", None) and self.request.method.upper() == "POST":
            return MovimientoInventarioCreateSerializer
        return MovimientoInventarioSerializer

    def create(self, request, *args, **kwargs):
        services.obtener_categorias()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            movimiento = services.registrar_movimiento(
                fecha=data.get("fecha") or timezone.localdate(),
                tipo=data["tipo"],
                categoria=data["categoria"].slug,
                bodega=data.get("bodega"),
                cantidad=data["cantidad"],
                estado=data.get("estado"),
                recuperacion=data.get("recuperacion", 0),
                estado_recuperacion=data.get("estado_recuperacion"),
                es_inicial=False,
                usuario=request.user,
                motivo=data.get("motivo") or "",
                observaciones=data.get("observaciones") or "",
            )
        except Exception as exc:
            return _error_servicio(exc, "No se pudo registrar el movimiento.")
        return Response(MovimientoInventarioSerializer(movimiento).data, status=status.HTTP_201_CREATED)


class MovimientoDetailView(APIView):
    """Acciones sobre un movimiento: validar, editar o eliminar."""

    permission_classes = [PuedeAcceder, PuedeValidarMovimiento]

    def post(self, request, movimiento_id, accion=None):
        movimiento = get_object_or_404(MovimientoInventario, pk=movimiento_id)
        if accion == "validar":
            return self._validar(request, movimiento)
        if accion == "editar":
            return self._editar(request, movimiento)
        if accion == "eliminar":
            return self._eliminar(request, movimiento)
        return Response(
            {"detalle": f"Acción no soportada: {accion}."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    def delete(self, request, movimiento_id):
        return self.post(request, movimiento_id, accion="eliminar")

    def _validar(self, request, movimiento):
        with transaction.atomic():
            bloqueado = MovimientoInventario.objects.select_for_update().get(pk=movimiento.pk)
            self.check_object_permissions(request, bloqueado)
            if not bloqueado.validado:
                bloqueado.validado = True
                bloqueado.save(update_fields=["validado"])
                beneficiario = servicios_gamificacion.usuario_responsable(bloqueado, request.user)
                servicios_gamificacion.registrar_movimiento_validado(beneficiario, bloqueado)
                servicios_gamificacion.evaluar_insignias(beneficiario)
        return Response(
            {
                "movimiento": MovimientoInventarioSerializer(bloqueado).data,
                "message": "Movimiento validado correctamente.",
            },
            status=status.HTTP_200_OK,
        )

    def _editar(self, request, movimiento):
        if not IsAdministrador().has_permission(request, self):
            return Response(
                {"detalle": "Solo un administrador puede modificar movimientos."},
                status=status.HTTP_403_FORBIDDEN,
            )
        data = request.data
        fecha_edicion = movimiento.fecha
        if data.get("fecha"):
            try:
                fecha_edicion = _date.fromisoformat(str(data["fecha"]))
            except ValueError:
                return Response(
                    {"detalle": "La fecha debe tener formato ISO YYYY-MM-DD."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        try:
            movimiento_editado = services.editar_movimiento(
                movimiento.pk,
                fecha=fecha_edicion,
                tipo=data.get("tipo") or movimiento.tipo,
                categoria=data.get("categoria") or movimiento.categoria.slug,
                cantidad=data.get("cantidad") if data.get("cantidad") is not None else movimiento.cantidad,
                estado=data.get("estado"),
                recuperacion=data.get("recuperacion"),
                estado_recuperacion=data.get("estado_recuperacion"),
                bodega=data.get("bodega"),
                motivo=data.get("motivo") if data.get("motivo") is not None else movimiento.motivo,
                observaciones=data.get("observaciones") if data.get("observaciones") is not None else movimiento.observaciones,
                usuario_admin=request.user,
            )
        except Exception as exc:
            return _error_servicio(exc, "No se pudo editar el movimiento.")
        return Response(MovimientoInventarioSerializer(movimiento_editado).data, status=status.HTTP_200_OK)

    def _eliminar(self, request, movimiento):
        if not IsAdministrador().has_permission(request, self):
            return Response(
                {"detalle": "Solo un administrador puede eliminar movimientos."},
                status=status.HTTP_403_FORBIDDEN,
            )
        respuesta = services.eliminar_movimiento(movimiento.pk, usuario_admin=request.user)
        return Response(respuesta, status=status.HTTP_200_OK)


class RegistroJornadaRapidaView(APIView):
    """Registro único de inicial + compras + ventas + mermas de la jornada."""

    permission_classes = [PuedeAcceder]

    def post(self, request):
        serializer = RegistroJornadaRapidoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        filas = datos.get("filas") or []
        if any(int(f.get("inicial", 0) or 0) > 0 for f in filas):
            if not IsAdministrador().has_permission(request, self):
                return Response(
                    {"detalle": "Solo un administrador puede ingresar el inventario inicial."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        try:
            resultado = services.registrar_jornada_rapida(
                fecha=datos.get("fecha") or timezone.localdate(),
                estado=datos.get("estado"),
                filas=filas,
                usuario=request.user,
                observaciones=datos.get("observaciones") or "",
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(
            {
                "fecha": resultado["fecha"],
                "estado": resultado["estado"],
                "resumen": resultado["resumen"],
                "movimientos": [
                    MovimientoInventarioSerializer(m).data for m in resultado["movimientos"]
                ],
            },
            status=status.HTTP_201_CREATED,
        )


class JornadaCloseView(APIView):
    """Cierre de la jornada de inventario del día."""

    permission_classes = [PuedeAcceder]

    def post(self, request):
        if not IsAdministrador().has_permission(request, self):
            return Response(
                {"detalle": "Solo un administrador puede cerrar la jornada."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = CerrarJornadaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        fecha = datos.get("fecha") or timezone.localdate()
        try:
            inventario = services.cerrar_jornada(
                fecha=fecha,
                usuario=request.user,
                observaciones=datos.get("observaciones") or "",
                conteo_fisico=datos.get("conteo_fisico") or {},
            )
        except Exception as exc:
            return _error_servicio(exc, "No se pudo cerrar la jornada.")
        return Response(InventarioDiarioSerializer(inventario).data, status=status.HTTP_200_OK)


def _error_validacion(exc):
    """Convierte ValidationError de dominio en una respuesta 400."""
    detalle = getattr(exc, "message_dict", None) or {"detalle": "; ".join(exc.messages)}
    return Response(detalle, status=status.HTTP_400_BAD_REQUEST)


class SolicitarAjusteView(APIView):
    """Solicita un ajuste sin editar el histórico de movimientos."""

    permission_classes = [PuedeAcceder]
    serializer_class = SolicitarAjusteSerializer

    def post(self, request, movimiento_id):
        movimiento = get_object_or_404(MovimientoInventario, pk=movimiento_id)
        serializer = SolicitarAjusteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            solicitud = services.solicitar_ajuste(
                movimiento=movimiento,
                solicitante=request.user,
                cambios=serializer.validated_data["cambios"],
                motivo=serializer.validated_data["motivo"],
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(
            SolicitudAjusteSerializer(solicitud).data,
            status=status.HTTP_201_CREATED,
        )


class SolicitudAjusteListView(generics.ListAPIView):
    """Solicitudes propias (los administradores ven todas)."""

    serializer_class = SolicitudAjusteSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        queryset = SolicitudAjuste.objects.select_related(
            "movimiento", "solicitante", "resuelta_por"
        ).all()
        if not IsAdministrador().has_permission(self.request, self):
            queryset = queryset.filter(solicitante=self.request.user)
        movimiento = self.request.query_params.get("movimiento")
        estado = self.request.query_params.get("estado")
        if movimiento:
            queryset = queryset.filter(movimiento_id=id_o_none(movimiento))
        if estado:
            queryset = queryset.filter(estado=estado)
        return queryset.order_by("-fecha_solicitud")


class ResolverAjusteView(APIView):
    """Cierra una solicitud de ajuste (solo administrador)."""

    permission_classes = [IsAdministrador]
    serializer_class = None

    def post(self, request, solicitud_id):
        solicitud = get_object_or_404(SolicitudAjuste, pk=solicitud_id)
        if "aceptada" not in request.data or not isinstance(request.data["aceptada"], bool):
            return Response(
                {"aceptada": "Debes indicar si la solicitud se acepta (true/false)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        aceptada = request.data["aceptada"]
        try:
            resuelta = services.resolver_ajuste(
                solicitud=solicitud,
                administrador=request.user,
                aceptada=aceptada,
                observaciones=request.data.get("observaciones") or "",
            )
        except DjangoValidationError as exc:
            return _error_validacion(exc)
        return Response(SolicitudAjusteSerializer(resuelta).data, status=status.HTTP_200_OK)
