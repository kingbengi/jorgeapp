from django.core.files.storage import default_storage
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.services import registrar_auditoria
from flota.models import Camion
from flota.serializers import CamionFotoSerializer, CamionSerializer, CamionUbicacionSerializer
from users.permissions import (
    EsLoretoOAdministrador,
    IsAdministrador,
    PuedeAcceder,
    PuedeGestionarFotosCamion,
)


def _registrar_mision_foto(usuario, camion):
    """La misión de fotos nunca debe impedir guardar la imagen."""
    try:
        from gamificacion.services import registrar_foto_camion

        registrar_foto_camion(usuario, camion)
    except Exception:
        pass


class CamionListCreateView(generics.ListCreateAPIView):
    """Listado de camiones y alta de nuevas unidades.

    Cualquier usuario autenticado puede consultar la flota; solo un
    administrador puede crear, editar o eliminar camiones. Las fotos se envían
    como ``multipart/form-data`` en el campo ``foto``; Gustavo puede cargarlas
    y quitarlas desde los endpoints dedicados, sin tocar el resto de datos.
    """

    serializer_class = CamionSerializer

    def get_permissions(self):
        if self.request.method == "GET":
            return [PuedeAcceder()]
        return [IsAdministrador()]

    def get_queryset(self):
        queryset = Camion.objects.all()
        estado = self.request.query_params.get("estado")
        if estado:
            queryset = queryset.filter(estado=estado)
        activo = self.request.query_params.get("activo")
        if activo in ("true", "false"):
            queryset = queryset.filter(activo=activo == "true")
        buscar = (self.request.query_params.get("buscar") or "").strip()
        if buscar:
            queryset = queryset.filter(patente__icontains=buscar)
        return queryset.order_by("patente")

    def perform_create(self, serializer):
        camion = serializer.save()
        if camion.foto:
            _registrar_mision_foto(self.request.user, camion)
        registrar_auditoria(
            usuario=self.request.user,
            accion="CREAR_CAMION",
            entidad="CAMION",
            entidad_id=camion.pk,
            detalle={
                "patente": camion.patente,
                "estado": camion.estado,
                "motivo": camion.motivo,
                "activo": camion.activo,
                "con_foto": bool(camion.foto),
            },
        )


class CamionDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Detalle y mantenimiento de un camión (solo administradores)."""

    serializer_class = CamionSerializer
    queryset = Camion.objects.all()

    def get_permissions(self):
        if self.request.method == "GET":
            return [PuedeAcceder()]
        return [IsAdministrador()]

    def perform_update(self, serializer):
        anterior = serializer.instance.foto.name if serializer.instance and serializer.instance.foto else None
        camion = serializer.save()
        actual = camion.foto.name if camion.foto else None
        if actual and actual != anterior:
            _registrar_mision_foto(self.request.user, camion)
        if anterior and anterior != actual and default_storage.exists(anterior):
            default_storage.delete(anterior)
        registrar_auditoria(
            usuario=self.request.user,
            accion="EDITAR_CAMION",
            entidad="CAMION",
            entidad_id=camion.pk,
            detalle={
                "patente": camion.patente,
                "estado": camion.estado,
                "motivo": camion.motivo,
                "activo": camion.activo,
                "foto_cambiada": anterior != actual,
            },
        )

    def perform_destroy(self, instance):
        datos = {
            "patente": instance.patente,
            "estado": instance.estado,
            "motivo": instance.motivo,
        }
        pk = instance.pk
        if instance.foto and default_storage.exists(instance.foto.name):
            instance.foto.delete(save=False)
        instance.delete()
        registrar_auditoria(
            usuario=self.request.user,
            accion="ELIMINAR_CAMION",
            entidad="CAMION",
            entidad_id=pk,
            detalle=datos,
        )


class CamionUbicacionView(APIView):
    """Actualiza sólo la ubicación geográfica del camión."""

    permission_classes = [EsLoretoOAdministrador]

    def patch(self, request, pk):
        camion = get_object_or_404(Camion, pk=pk)
        serializer = CamionUbicacionSerializer(camion, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        registrar_auditoria(
            usuario=request.user,
            accion="EDITAR_UBICACION_CAMION",
            entidad="CAMION",
            entidad_id=camion.pk,
            detalle={
                "patente": camion.patente,
                "latitud": str(camion.latitud),
                "longitud": str(camion.longitud),
                "ubicacion_confirmada": camion.ubicacion_confirmada,
            },
        )
        return Response(CamionSerializer(camion, context={"request": request}).data)


class CamionFotoUpdateView(APIView):
    """Carga o reemplaza la foto de un camión.

    A diferencia del CRUD general, este endpoint autoriza también a Gustavo:
    sólo acepta el campo ``foto``, por lo que no puede alterar patentes,
    estados, motivos ni observaciones.
    """

    permission_classes = [PuedeGestionarFotosCamion]

    def post(self, request, pk):
        camion = get_object_or_404(Camion, pk=pk)
        anterior = camion.foto.name if camion.foto else None
        serializer = CamionFotoSerializer(
            camion,
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        camion = serializer.save()
        actual = camion.foto.name if camion.foto else None
        if anterior and anterior != actual and default_storage.exists(anterior):
            default_storage.delete(anterior)
        if actual and actual != anterior:
            _registrar_mision_foto(request.user, camion)
        registrar_auditoria(
            usuario=request.user,
            accion="EDITAR_FOTO_CAMION",
            entidad="CAMION",
            entidad_id=camion.pk,
            detalle={"patente": camion.patente, "foto": actual},
        )
        return Response(
            CamionSerializer(camion, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class CamionFotoDeleteView(APIView):
    """Quita la foto de un camión sin borrar el resto de sus datos."""

    permission_classes = [PuedeGestionarFotosCamion]

    def post(self, request, pk):
        camion = get_object_or_404(Camion, pk=pk)
        if camion.foto:
            nombre = camion.foto.name
            camion.foto = None
            camion.save(update_fields=["foto", "actualizado_en"])
            if default_storage.exists(nombre):
                default_storage.delete(nombre)
            registrar_auditoria(
                usuario=request.user,
                accion="ELIMINAR_FOTO_CAMION",
                entidad="CAMION",
                entidad_id=camion.pk,
                detalle={"patente": camion.patente, "foto": nombre},
            )
        return Response(
            CamionSerializer(camion, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )
