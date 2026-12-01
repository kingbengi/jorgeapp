from rest_framework import serializers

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
from inventario import services


class BodegaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bodega
        fields = ["id", "nombre", "codigo", "direccion", "descripcion", "activa", "creado_en"]
        read_only_fields = ["id", "creado_en"]


class CategoriaCilindroSerializer(serializers.ModelSerializer):
    class Meta:
        model = CategoriaCilindro
        fields = ["id", "slug", "nombre", "descripcion", "orden", "activo"]


class MovimientoInventarioSerializer(serializers.ModelSerializer):
    categoria_slug = serializers.CharField(source="categoria.slug", read_only=True)
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    bodega_nombre = serializers.CharField(source="bodega.nombre", read_only=True, allow_null=True)
    usuario_email = serializers.CharField(source="usuario.email", read_only=True)
    deltas = serializers.SerializerMethodField()

    class Meta:
        model = MovimientoInventario
        fields = [
            "id",
            "fecha",
            "fecha_hora",
            "tipo",
            "categoria",
            "categoria_slug",
            "categoria_nombre",
            "bodega",
            "bodega_nombre",
            "cantidad",
            "estado",
            "recuperacion",
            "estado_recuperacion",
            "es_inicial",
            "deltas",
            "usuario",
            "usuario_email",
            "motivo",
            "observaciones",
            "validado",
        ]

    def get_deltas(self, obj):
        return services.calcular_deltas(
            obj.tipo,
            obj.estado,
            obj.cantidad,
            obj.recuperacion,
            obj.estado_recuperacion,
        )

    def validate(self, attrs):
        tipo = attrs.get("tipo") or (self.instance.tipo if self.instance else None)
        cantidad = attrs.get("cantidad")
        if cantidad is None and self.instance is not None:
            cantidad = self.instance.cantidad
        if cantidad is not None and cantidad <= 0:
            raise serializers.ValidationError({"cantidad": "La cantidad debe ser mayor a cero."})

        recuperacion = attrs.get("recuperacion")
        if recuperacion is None and self.instance is not None:
            recuperacion = self.instance.recuperacion
        if (
            tipo in (MovimientoInventario.Tipo.VENTA, MovimientoInventario.Tipo.INTERCAMBIO)
            and cantidad is not None
            and recuperacion is not None
            and recuperacion > cantidad
        ):
            raise serializers.ValidationError(
                {"recuperacion": "No se pueden recuperar más cilindros que los entregados."}
            )

        motivo = attrs.get("motivo")
        if motivo is None and self.instance is not None:
            motivo = self.instance.motivo
        if tipo == MovimientoInventario.Tipo.MERMA and not (motivo or "").strip():
            raise serializers.ValidationError({"motivo": "El motivo de la merma es obligatorio."})
        return attrs


class InventarioDiarioSerializer(serializers.ModelSerializer):
    usuario_email = serializers.CharField(source="usuario.email", read_only=True)

    class Meta:
        model = InventarioDiario
        fields = [
            "id",
            "fecha",
            "usuario",
            "usuario_email",
            "estado",
            "observaciones",
            "finales",
            "saldos",
            "conteo_fisico",
            "cerrado_en",
        ]
        read_only_fields = ["id", "finales", "saldos", "conteo_fisico"]


class MovimientoInventarioCreateSerializer(serializers.ModelSerializer):
    """Serializer de entrada para operaciones de bodega (compatible con el anterior)."""

    categoria = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=CategoriaCilindro.objects.all(),
    )
    bodega = serializers.PrimaryKeyRelatedField(
        queryset=Bodega.objects.filter(activa=True),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = MovimientoInventario
        fields = [
            "fecha",
            "tipo",
            "categoria",
            "bodega",
            "cantidad",
            "estado",
            "recuperacion",
            "estado_recuperacion",
            "es_inicial",
            "motivo",
            "observaciones",
        ]
        required = ["tipo", "categoria", "cantidad"]
        # ``es_inicial`` fija saldos sin validar negativos: solo puede ponerlo
        # el servicio interno de jornada, nunca el cliente del API.
        read_only_fields = ["es_inicial"]
        extra_kwargs = {
            "fecha": {"required": False},
            "estado": {"required": False},
            "recuperacion": {"required": False},
            "estado_recuperacion": {"required": False},
            "motivo": {"required": False, "allow_blank": True},
            "observaciones": {"required": False, "allow_blank": True},
        }

    def validate(self, attrs):
        tipo = attrs.get("tipo")
        cantidad = attrs.get("cantidad")
        recuperacion = attrs.get("recuperacion", 0) or 0
        if (
            tipo in (MovimientoInventario.Tipo.VENTA, MovimientoInventario.Tipo.INTERCAMBIO)
            and recuperacion > cantidad
        ):
            raise serializers.ValidationError(
                {"recuperacion": "No se pueden recuperar más cilindros que los entregados."}
            )
        if tipo == MovimientoInventario.Tipo.MERMA and not (attrs.get("motivo") or "").strip():
            raise serializers.ValidationError({"motivo": "El motivo de la merma es obligatorio."})
        return attrs


class SalidaCamionSerializer(serializers.ModelSerializer):
    camion_patente = serializers.CharField(source="camion.patente", read_only=True, allow_null=True)
    usuario_email = serializers.CharField(source="usuario.email", read_only=True, allow_null=True)

    class Meta:
        model = SalidaCamion
        fields = [
            "id", "conteo", "camion", "camion_patente",
            "cantidad", "hora", "observaciones", "usuario_email", "registrado_en",
        ]
        read_only_fields = ["id", "camion_patente", "usuario_email", "registrado_en"]


class SalidaCamionCreateSerializer(serializers.Serializer):
    camion = serializers.PrimaryKeyRelatedField(queryset=Camion.objects.all())

    def validate_camion(self, value):
        if not value.activo:
            raise serializers.ValidationError("El camión está inactivo y no puede salir a terreno.")
        if value.estado == Camion.Estado.PANA:
            raise serializers.ValidationError("El camión está en pana y no puede salir a terreno.")
        if value.estado != Camion.Estado.OPERATIVO:
            raise serializers.ValidationError(
                f"El camión está {value.get_estado_display().lower()} y no puede salir a terreno."
            )
        return value

    cantidad = serializers.IntegerField(min_value=1, default=1)
    hora = serializers.TimeField(required=False, allow_null=True)
    observaciones = serializers.CharField(required=False, allow_blank=True, default="")


class ConteoBodegaSerializer(serializers.ModelSerializer):
    categoria = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=CategoriaCilindro.objects.all(),
    )
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True, allow_null=True)
    usuario_email = serializers.CharField(source="usuario.email", read_only=True, allow_null=True)
    salidas = SalidaCamionSerializer(source="salidas_camiones", many=True, read_only=True)
    total = serializers.IntegerField(read_only=True)

    class Meta:
        model = ConteoBodega
        fields = [
            "id",
            "fecha",
            "categoria",
            "categoria_nombre",
            "salidas_manana",
            "en_bodega",
            "cambios",
            "pallets",
            "camiones_local",
            "salidas",
            "total",
            "observaciones",
            "usuario",
            "usuario_email",
            "registrado_en",
        ]
        read_only_fields = ["id", "total", "usuario", "usuario_email", "registrado_en"]


class ConteoBodegaFilaSerializer(serializers.Serializer):
    categoria = serializers.SlugField()
    salidas_manana = serializers.IntegerField(min_value=0, required=False, default=0)
    en_bodega = serializers.IntegerField(min_value=0, required=False, default=0)
    cambios = serializers.IntegerField(min_value=0, required=False, default=0)
    pallets = serializers.IntegerField(min_value=0, required=False, default=0)
    camiones_local = serializers.IntegerField(min_value=0, required=False, default=0)


class ConteoBodegaLoteSerializer(serializers.Serializer):
    fecha = serializers.DateField(required=False)
    observaciones = serializers.CharField(required=False, allow_blank=True, default="")
    filas = serializers.ListField(child=ConteoBodegaFilaSerializer(), allow_empty=False)


class RegistroJornadaFilaSerializer(serializers.Serializer):
    categoria = serializers.SlugField()
    inicial = serializers.IntegerField(min_value=0, required=False, default=0)
    compras = serializers.IntegerField(min_value=0, required=False, default=0)
    ventas = serializers.IntegerField(min_value=0, required=False, default=0)
    mermas = serializers.IntegerField(min_value=0, required=False, default=0)


class RegistroJornadaRapidoSerializer(serializers.Serializer):
    fecha = serializers.DateField(required=False)
    estado = serializers.ChoiceField(
        choices=MovimientoInventario.EstadoCilindro.choices,
        default=MovimientoInventario.EstadoCilindro.LLENO,
    )
    filas = serializers.ListField(child=RegistroJornadaFilaSerializer(), allow_empty=False)
    observaciones = serializers.CharField(required=False, allow_blank=True, default="")


class CerrarJornadaSerializer(serializers.Serializer):
    fecha = serializers.DateField(required=False)
    observaciones = serializers.CharField(required=False, allow_blank=True, default="")
    conteo_fisico = serializers.JSONField(required=False, default=dict)


class SolicitudAjusteSerializer(serializers.ModelSerializer):
    solicitante_email = serializers.CharField(source="solicitante.email", read_only=True)
    movimiento_id = serializers.IntegerField(source="movimiento.pk", read_only=True)

    class Meta:
        model = SolicitudAjuste
        fields = [
            "id",
            "movimiento",
            "movimiento_id",
            "solicitante",
            "solicitante_email",
            "cambios",
            "motivo",
            "estado",
            "fecha_solicitud",
            "resuelta_por",
            "fecha_resolucion",
            "observaciones_resolucion",
        ]
        read_only_fields = [
            "id",
            "solicitante",
            "estado",
            "fecha_solicitud",
            "resuelta_por",
            "fecha_resolucion",
            "observaciones_resolucion",
        ]


class SolicitarAjusteSerializer(serializers.Serializer):
    cambios = serializers.JSONField()
    motivo = serializers.CharField(allow_blank=False, trim_whitespace=True)
