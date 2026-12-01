from django.conf import settings
from django.db import models


class CategoriaCilindro(models.Model):
    """Catálogo de categorías de cilindros de gas (5 KG, 11 KG, 15 KG, 45 KG)."""

    slug = models.SlugField(
        max_length=20,
        unique=True,
        help_text="Identificador técnico de la categoría, ej: 5KG.",
    )
    nombre = models.CharField(max_length=50, help_text="Nombre comercial, ej: 5 KG.")
    descripcion = models.TextField(blank=True, default="")
    orden = models.PositiveIntegerField(default=0)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["orden", "nombre"]
        verbose_name = "Categoría de cilindro"
        verbose_name_plural = "Categorías de cilindros"

    def __str__(self):
        return self.nombre


class Bodega(models.Model):
    """Almacén físico donde se guardan los cilindros."""

    nombre = models.CharField(max_length=100, unique=True, help_text="Nombre de la bodega.")
    codigo = models.SlugField(
        max_length=30,
        unique=True,
        null=True,
        blank=True,
        help_text="Código corto opcional, ej: bodega-central.",
    )
    direccion = models.CharField(max_length=255, blank=True, default="")
    descripcion = models.TextField(blank=True, default="")
    activa = models.BooleanField(default=True)
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["nombre"]
        verbose_name = "Bodega"
        verbose_name_plural = "Bodegas"

    def __str__(self):
        return self.nombre


class InventarioDiario(models.Model):
    """Cabecera de la jornada de inventario de una fecha determinada."""

    class Estado(models.TextChoices):
        ABIERTA = "ABIERTA", "Abierta"
        CERRADA = "CERRADA", "Cerrada"

    fecha = models.DateField()
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="inventarios_diarios",
    )
    estado = models.CharField(
        max_length=10,
        choices=Estado.choices,
        default=Estado.ABIERTA,
    )
    observaciones = models.TextField(blank=True, default="")
    finales = models.JSONField(
        default=dict,
        blank=True,
        help_text='Snapshot de finales totales por categoría, ej: {"5KG": 3}. Se conserva por compatibilidad.',
    )
    saldos = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            'Snapshot de saldos por categoría y estado, '
            'ej: {"5KG": {"LLENO": 2, "VACIO": 1, "TOTAL": 3}}.'
        ),
    )
    conteo_fisico = models.JSONField(
        default=dict,
        blank=True,
        help_text='Conteo físico declarado al cerrar, por categoría y estado.',
    )
    cerrado_en = models.DateTimeField(blank=True, null=True)

    class Meta:
        ordering = ["-fecha"]
        constraints = [
            models.UniqueConstraint(
                fields=["fecha"],
                name="inventario_diario_fecha_unica",
            ),
        ]

    def __str__(self):
        return f"{self.fecha} - {self.get_estado_display()}"


class MovimientoInventario(models.Model):
    """Movimiento de compra, venta, merma, devolución, canje o intercambio."""

    class Tipo(models.TextChoices):
        COMPRA = "COMPRA", "Compra"
        VENTA = "VENTA", "Venta"
        MERMA = "MERMA", "Merma"
        ENTRADA = "ENTRADA", "Entrada"
        SALIDA = "SALIDA", "Salida"
        DEVOLUCION = "DEVOLUCION", "Devolución"
        INTERCAMBIO = "INTERCAMBIO", "Intercambio"
        CANJE = "CANJE", "Canje con proveedor"

    class EstadoCilindro(models.TextChoices):
        LLENO = "LLENO", "Lleno"
        VACIO = "VACIO", "Vacío"

    fecha = models.DateField()
    fecha_hora = models.DateTimeField(auto_now_add=True)
    bodega = models.ForeignKey(
        Bodega,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="movimientos_bodega",
        help_text="Bodega origen/destino. Vacío = bodega global histórica.",
    )
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    categoria = models.ForeignKey(
        CategoriaCilindro,
        on_delete=models.CASCADE,
        related_name="movimientos",
    )
    cantidad = models.PositiveIntegerField()
    estado = models.CharField(
        max_length=5,
        choices=EstadoCilindro.choices,
        default=EstadoCilindro.LLENO,
    )
    recuperacion = models.PositiveIntegerField(
        default=0,
        help_text="Cantidad recibida a cambio (vacíos en venta con intercambio).",
    )
    estado_recuperacion = models.CharField(
        max_length=5,
        choices=EstadoCilindro.choices,
        default=EstadoCilindro.VACIO,
        help_text="Estado de los cilindros recibidos a cambio.",
    )
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="movimientos_inventario",
    )
    motivo = models.CharField(max_length=255, blank=True, default="")
    observaciones = models.TextField(blank=True, default="")
    validado = models.BooleanField(default=False)
    es_inicial = models.BooleanField(
        default=False,
        help_text=(
            "Marca el saldo inicial declarado de la jornada. "
            "Establece el stock en lugar de sumarlo; no altera los movimientos históricos."
        ),
    )

    class Meta:
        ordering = ["-fecha_hora"]
        verbose_name = "Movimiento de inventario"
        verbose_name_plural = "Movimientos de inventario"

    def __str__(self):
        return f"{self.get_tipo_display()} - {self.categoria.nombre} - {self.cantidad} ({self.get_estado_display()})"


class ConteoBodega(models.Model):
    """Conteo físico de bodega por categoría para verificar la operación diaria."""

    fecha = models.DateField()
    categoria = models.ForeignKey(
        CategoriaCilindro,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="conteos_bodega",
        verbose_name="Categoría",
    )
    salidas_manana = models.PositiveIntegerField(
        default=0,
        verbose_name="Salidas de camiones en la mañana",
    )
    en_bodega = models.PositiveIntegerField(default=0, verbose_name="Bodega")
    cambios = models.PositiveIntegerField(default=0, verbose_name="Cambios")
    pallets = models.PositiveIntegerField(default=0, verbose_name="Pallets")
    camiones_local = models.PositiveIntegerField(default=0, verbose_name="Camiones en el local")
    observaciones = models.TextField(blank=True, default="")
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="conteos_bodega",
    )
    registrado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-fecha", "-registrado_en"]
        verbose_name = "Conteo de bodega"
        verbose_name_plural = "Conteos de bodega"
        constraints = [
            models.UniqueConstraint(
                fields=["fecha", "categoria"],
                name="conteo_bodega_fecha_categoria_unica",
            )
        ]

    @property
    def total(self):
        return (
            int(self.salidas_manana or 0)
            + int(self.en_bodega or 0)
            + int(self.cambios or 0)
            + int(self.pallets or 0)
            + int(self.camiones_local or 0)
        )

    def __str__(self):
        nombre = self.categoria.nombre if self.categoria_id else "Sin categoría"
        return f"Conteo {self.fecha} · {nombre} · total {self.total}"


class SalidaCamion(models.Model):
    """Salida de un camión registrada dentro de un conteo por categoría."""

    conteo = models.ForeignKey(
        ConteoBodega,
        on_delete=models.CASCADE,
        related_name="salidas_camiones",
    )
    camion = models.ForeignKey(
        "flota.Camion",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="salidas",
    )
    cantidad = models.PositiveIntegerField(default=1)
    hora = models.TimeField(null=True, blank=True)
    observaciones = models.TextField(blank=True, default="")
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="salidas_camiones",
    )
    registrado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["hora", "registrado_en"]
        verbose_name = "Salida de camión"
        verbose_name_plural = "Salidas de camiones"

    def __str__(self):
        return f"{self.camion or 'Camión'} · {self.cantidad}"


class SolicitudAjuste(models.Model):
    """Petición de corrección de un movimiento; no modifica el histórico.

    El solicitante propone cambios y un administrador decide. La corrección
    efectiva se realiza con el servicio administrativo existente.
    """

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        RESUELTA = "RESUELTA", "Resuelta"
        RECHAZADA = "RECHAZADA", "Rechazada"

    movimiento = models.ForeignKey(
        MovimientoInventario,
        on_delete=models.CASCADE,
        related_name="solicitudes_ajuste",
    )
    solicitante = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="solicitudes_ajuste",
    )
    cambios = models.JSONField(default=dict, blank=True)
    motivo = models.TextField()
    estado = models.CharField(
        max_length=10,
        choices=Estado.choices,
        default=Estado.PENDIENTE,
    )
    fecha_solicitud = models.DateTimeField(auto_now_add=True)
    resuelta_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ajustes_resueltos",
    )
    fecha_resolucion = models.DateTimeField(null=True, blank=True)
    observaciones_resolucion = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-fecha_solicitud"]

    def __str__(self):
        return f"Ajuste {self.estado} - movimiento {self.movimiento_id}"
