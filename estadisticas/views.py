from datetime import date as _date

from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from inventario import services
from users.permissions import PuedeAcceder


class ResumenEstadisticoView(APIView):
    """Resumen estadístico de operaciones del día (prepara el terreno a reportes)."""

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

        movimientos = list(services.historial_movimientos(fecha=fecha))
        resumen = {}
        for tipo in services.TIPOS_VALIDOS:
            registros = [m for m in movimientos if m.tipo == tipo]
            resumen[tipo.lower()] = {
                "cantidad": sum(m.cantidad for m in registros),
                "recuperacion": sum(m.recuperacion for m in registros),
                "registros": len(registros),
            }

        return Response(
            {
                "fecha": fecha.isoformat(),
                "total_movimientos": len(movimientos),
                "operaciones": resumen,
                "saldos": services.saldos_para_fecha(fecha),
                # Compatibilidad con el formato anterior.
                "compras": resumen["compra"],
                "ventas": resumen["venta"],
                "mermas": resumen["merma"],
            },
            status=status.HTTP_200_OK,
        )
