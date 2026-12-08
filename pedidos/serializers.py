from rest_framework import serializers

from pedidos.models import Pedido


class PedidoSerializer(serializers.ModelSerializer):
    """Salida (y alta normalizada) de un pedido recibido por Chatfuel."""

    class Meta:
        model = Pedido
        fields = [
            "id",
            "origen",
            "estado",
            "nombre",
            "telefono",
            "correo",
            "direccion",
            "comuna",
            "producto",
            "cantidad",
            "notas",
            "external_id",
            "datos",
            "creado_en",
            "actualizado_en",
        ]
        # ``origen``, ``estado`` y ``datos`` los fija la vista al guardar:
        # un cliente externo no puede elegirlos ni sobrescribir el registro.
        read_only_fields = [
            "id",
            "origen",
            "estado",
            "datos",
            "creado_en",
            "actualizado_en",
        ]
        extra_kwargs = {
            "nombre": {"required": False, "allow_blank": True},
            "telefono": {"required": False, "allow_blank": True},
            "correo": {"required": False, "allow_blank": True},
            "direccion": {"required": False, "allow_blank": True},
            "comuna": {"required": False, "allow_blank": True},
            "producto": {"required": False, "allow_blank": True},
            "cantidad": {"required": False, "allow_null": True},
            "notas": {"required": False, "allow_blank": True},
            "external_id": {"required": False, "allow_blank": True},
        }
