from rest_framework import serializers

from inventario.models import CategoriaCilindro
from pedidos.models import Cliente, Pedido, PedidoLinea


class CategoriaCilindroLightSerializer(serializers.ModelSerializer):
    class Meta:
        model = CategoriaCilindro
        fields = ["id", "slug", "nombre"]


class PedidoLineaSerializer(serializers.ModelSerializer):
    categoria = CategoriaCilindroLightSerializer(read_only=True)

    class Meta:
        model = PedidoLinea
        fields = ["id", "categoria", "formato", "formato_kg", "cantidad", "descripcion"]
        read_only_fields = fields


class PedidoSerializer(serializers.ModelSerializer):
    categoria = CategoriaCilindroLightSerializer(read_only=True)
    categoria_id = serializers.PrimaryKeyRelatedField(
        queryset=CategoriaCilindro.objects.filter(activo=True),
        source="categoria",
        write_only=True,
        required=False,
        allow_null=True,
    )
    cliente_id = serializers.PrimaryKeyRelatedField(
        queryset=Cliente.objects.all(),
        source="cliente",
        write_only=True,
        required=False,
        allow_null=True,
    )
    cliente_nombre = serializers.SerializerMethodField()
    numero_pedido = serializers.SerializerMethodField()
    formatos = PedidoLineaSerializer(many=True, read_only=True)
    usuario_email = serializers.CharField(source="usuario.email", read_only=True)

    class Meta:
        model = Pedido
        fields = [
            "id",
            "pedido_id",
            "numero_pedido",
            "origen",
            "canal",
            "nombre",
            "cliente",
            "cliente_id",
            "cliente_nombre",
            "telefono",
            "correo",
            "direccion",
            "comuna",
            "medio_pago",
            "producto",
            "cantidad",
            "categoria",
            "categoria_id",
            "formatos",
            "total",
            "repartidor",
            "fecha",
            "observaciones",
            "notas",
            "external_id",
            "datos",
            "latitud",
            "longitud",
            "ubicacion_confirmada",
            "usuario",
            "usuario_email",
            "estado",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = [
            "id",
            "pedido_id",
            "cliente",
            "usuario",
            "creado_en",
            "actualizado_en",
        ]
        extra_kwargs = {
            "nombre": {"required": False, "allow_blank": True},
            "telefono": {"required": False, "allow_blank": True},
            "correo": {"required": False, "allow_blank": True},
            "direccion": {"required": False, "allow_blank": True},
            "comuna": {"required": False, "allow_blank": True},
            "medio_pago": {"required": False, "allow_blank": True},
            "producto": {"required": False, "allow_blank": True},
            "cantidad": {"required": False, "allow_null": True},
            "fecha": {"required": False, "allow_null": True},
            "observaciones": {"required": False, "allow_blank": True},
            "notas": {"required": False, "allow_blank": True},
            "total": {"required": False},
            "repartidor": {"required": False, "allow_blank": True},
            "external_id": {"required": False, "allow_blank": True},
            "datos": {"required": False},
            "origen": {"required": False},
            "canal": {"required": False, "allow_blank": True},
            "estado": {"required": False},
            "latitud": {"required": False, "allow_null": True},
            "longitud": {"required": False, "allow_null": True},
            "ubicacion_confirmada": {"required": False},
        }

    def get_cliente_nombre(self, instance):
        if instance.cliente_id:
            return instance.cliente.nombre
        return instance.nombre

    def get_numero_pedido(self, instance):
        return instance.pedido_id

    def validate_cantidad(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("La cantidad debe ser mayor a cero.")
        return value

    def validate_latitud(self, value):
        if value is not None and (value < -90 or value > 90):
            raise serializers.ValidationError("La latitud debe estar entre -90 y 90.")
        return value

    def validate_longitud(self, value):
        if value is not None and (value < -180 or value > 180):
            raise serializers.ValidationError("La longitud debe estar entre -180 y 180.")
        return value
