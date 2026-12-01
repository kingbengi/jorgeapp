from django.db import transaction
from django.db.models import Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView
from django.shortcuts import get_object_or_404

from gamificacion.models import EventoGamificacion, Insignia, Misión, NivelConfig, UsuarioInsignia
from gamificacion.serializers import (
    EventoGamificacionSerializer,
    InsigniaSerializer,
    MisionProgresoSerializer,
    MisiónSerializer,
    UsuarioInsigniaSerializer,
)
from gamificacion import services
from users.models import WorkerProfile
from users.serializers import WorkerProfileSerializer
from users.permissions import IsAdministrador, PuedeAcceder, PuedeValidarMovimiento


class PerfilGamificacionView(generics.RetrieveAPIView):
    """Perfil de gamificación (XP, PJG, nivel) del usuario autenticado."""

    serializer_class = WorkerProfileSerializer
    permission_classes = [PuedeAcceder]

    def get_object(self):
        # Recupera recompensas de inventario inicial que hayan quedado pendientes.
        services.sincronizar_recompensas_inventario_inicial(self.request.user)
        perfil = WorkerProfile.objects.filter(user=self.request.user).first()
        if perfil is None:
            perfil = WorkerProfile.objects.create(
                user=self.request.user,
                nombre=self.request.user.nombre or self.request.user.email,
            )
        return perfil


class MisionesView(generics.ListCreateAPIView):
    serializer_class = MisiónSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAdministrador()]
        return [PuedeAcceder()]

    def get_queryset(self):
        return Misión.objects.filter(activa=True).filter(
            Q(usuario__isnull=True) | Q(usuario=self.request.user)
        )

    def list(self, request, *args, **kwargs):
        misiones = services.misiones_con_progreso(request.user)
        payload = []
        for item in misiones:
            m = item["mision"]
            payload.append(
                {
                    "id": m.id,
                    "clave": m.clave,
                    "titulo": m.titulo,
                    "descripcion": m.descripcion,
                    "frecuencia": m.frecuencia,
                    "metrica": m.metrica,
                    "objetivo": item["objetivo"],
                    "recompensa_xp": m.recompensa_xp,
                    "recompensa_monedas": m.recompensa_monedas,
                    "activa": m.activa,
                    "actual": item["actual"],
                    "progreso": item["progreso"],
                    "completada": item["completada"],
                    "periodo": item["periodo"],
                }
            )
        return Response(MisionProgresoSerializer(payload, many=True).data)


class InsigniasView(generics.ListAPIView):
    serializer_class = InsigniaSerializer

    def get_queryset(self):
        return Insignia.objects.all()


class EventosGamificacionView(generics.ListAPIView):
    serializer_class = EventoGamificacionSerializer
    permission_classes = [PuedeAcceder]
    pagination_class = None

    def get_queryset(self):
        consulta = EventoGamificacion.objects.filter(user=self.request.user)
        limite = self.request.query_params.get("limit")
        if limite:
            try:
                return consulta[: max(int(limite), 1)]
            except (TypeError, ValueError):
                return consulta
        return consulta


class InsigniasConseguidasView(generics.ListAPIView):
    serializer_class = UsuarioInsigniaSerializer
    permission_classes = [PuedeAcceder]

    def get_queryset(self):
        return UsuarioInsignia.objects.filter(user=self.request.user).select_related("insignia")


class ValidarMovimientoView(generics.GenericAPIView):
    """Valida un movimiento de inventario y dispara recompensas de gamificación."""

    permission_classes = [PuedeAcceder, PuedeValidarMovimiento]
    serializer_class = None

    def post(self, request, movimiento_id):
        from inventario.models import MovimientoInventario
        from inventario.serializers import MovimientoInventarioSerializer

        nuevas = []
        with transaction.atomic():
            movimiento = get_object_or_404(
                MovimientoInventario.objects.select_for_update(), pk=movimiento_id
            )
            self.check_object_permissions(request, movimiento)
            if not movimiento.validado:
                movimiento.validado = True
                movimiento.save(update_fields=["validado"])
                beneficiario = services.usuario_responsable(movimiento, request.user)
                services.registrar_movimiento_validado(beneficiario, movimiento)
                nuevas = services.evaluar_insignias(beneficiario)
        return Response(
            {
                "movimiento": MovimientoInventarioSerializer(movimiento).data,
                "insignias_conseguidas": [i.clave for i in nuevas],
            },
            status=200,
        )
