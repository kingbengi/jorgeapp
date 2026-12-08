import re

from django.conf import settings
from django.db import models

from inventario.models import CategoriaCilindro


class Cliente(models.Model):
    """Registro de clientes del sistema (pueden tener varios pedidos)."""

    class MedioPago(models.TextChoices):
        EFECTIVO = "EFECTIVO", "Efectivo"
        TRANSFERENCIA = "TRANSFERENCIA", "Transferencia"
        DEBITO = "DEBITO", "Débito"
        CREDITO = "CREDITO", "Crédito"

    nombre = models.CharField(max_length=255, help_text="Nombre o razón social del cliente.")
    telefono = models.CharField(max_length=40, blank=True, default="", help_text="Teléfono de contacto.")
    correo = models.EmailField(blank=True, default="")
    direccion = models.CharField(max_length=255, blank=True, default="", help_text="Dirección del cliente.")
    comuna = models.CharField(max_length=120, blank=True, default="", help_text="Comuna o ciudad.")
    medio_pago = models.CharField(max_length=60, blank=True, default="", help_text="Último medio de pago registrado.")
    fecha_registro = models.DateTimeField(auto_now_add=True)
    activo = models.BooleanField(default=True)
    usuario_creador = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="clientes_creados",
    )

    class Meta:
        ordering = ["nombre"]
        verbose_name = "Cliente"
        verbose_name_plural = "Clientes"

    def __str__(self):
        return f"{self.nombre} – {self.telefono}".strip(" –")


class Pedido(models.Model):
    """Pedido recibido (Chatfuel/WhatsApp) o ingresado por el área operativa."""

    class Estado(models.TextChoices):
        RECIBIDO = "RECIBIDO", "Recibido"
        PENDIENTE = "PENDIENTE", "Pendiente"
        CONFIRMADO = "CONFIRMADO", "Confirmado"
        EN_REPARTO = "EN_REPARTO", "En reparto"
        ENTREGADO = "ENTREGADO", "Entregado"  # histórico: local usaba ENTREGADO
        CANCELADO = "CANCELADO", "Cancelado"

    pedido_id = models.CharField(
        max_length=20,
        unique=True,
        blank=True,
        help_text="Identificador único de pedido con formato JG-XXXXXX.",
    )
    origen = models.CharField(max_length=30, default="chatfuel")
    canal = models.CharField(max_length=30, blank=True, default="whatsapp")
    estado = models.CharField(
        max_length=20,
        choices=Estado.choices,
        default=Estado.RECIBIDO,
    )
    nombre = models.CharField(max_length=255, blank=True, default="")
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="pedidos",
        help_text="Cliente asociado al pedido (si existe en el registro).",
    )
    telefono = models.CharField(max_length=40, blank=True, default="")
    correo = models.EmailField(blank=True, default="")
    direccion = models.CharField(max_length=255, blank=True, default="")
    comuna = models.CharField(max_length=120, blank=True, default="")
    medio_pago = models.CharField(max_length=60, blank=True, default="")
    producto = models.CharField(max_length=255, blank=True, default="")
    cantidad = models.PositiveIntegerField(null=True, blank=True, default=1)
    categoria = models.ForeignKey(
        CategoriaCilindro,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="pedidos",
        help_text="Categoría de cilindro principal (ej: 5 KG, 11 KG).",
    )
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    repartidor = models.CharField(max_length=120, blank=True, default="")
    fecha = models.DateField(null=True, blank=True, help_text="Fecha solicitada para la entrega del pedido.")
    observaciones = models.TextField(blank=True, default="")
    notas = models.TextField(blank=True, default="")
    external_id = models.CharField(max_length=120, blank=True, default="", db_index=True)
    idempotency_key = models.CharField(max_length=160, blank=True, default="", db_index=True)
    datos = models.JSONField(default=dict, blank=True, help_text="Cuerpo JSON original recibido, campo por campo.")
    latitud = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitud = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    ubicacion_confirmada = models.BooleanField(default=False)
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="pedidos",
        help_text="Usuario que registró el pedido.",
    )
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-creado_en"]
        verbose_name = "Pedido"
        verbose_name_plural = "Pedidos"
        constraints = [
            models.UniqueConstraint(
                fields=["idempotency_key"],
                condition=~models.Q(idempotency_key=""),
                name="pedido_idempotency_key_unique",
            )
        ]

    def save(self, *args, **kwargs):
        if not self.pedido_id:
            self.pedido_id = self._siguiente_pedido_id()
        super().save(*args, **kwargs)

    @staticmethod
    def _siguiente_pedido_id():
        """Siguiente correlativo JG-XXXXXX libre (tolerante a huecos)."""
        maximo = 0
        for valor in Pedido.objects.exclude(pedido_id="").values_list("pedido_id", flat=True):
            match = re.match(r"^JG-(\d+)$", valor or "")
            if match:
                maximo = max(maximo, int(match.group(1)))
        siguiente = maximo + 1
        candidato = f"JG-{siguiente:06d}"
        while Pedido.objects.filter(pedido_id=candidato).exists():
            siguiente += 1
            candidato = f"JG-{siguiente:06d}"
        return candidato

    def __str__(self):
        identificador = self.pedido_id or f"#{self.pk}"
        quien = self.nombre or self.telefono or self.producto
        return f"Pedido {identificador} · {quien}".strip()


class IntegracionEvento(models.Model):
    """Evento de la integración Chatfuel, sin información confidencial."""

    class Nivel(models.TextChoices):
        INFO = "info", "Info"
        ERROR = "error", "Error"

    integracion = models.CharField(max_length=30, default="chatfuel", db_index=True)
    tipo = models.CharField(max_length=30, default="recepcion")
    nivel = models.CharField(max_length=10, choices=Nivel.choices, default=Nivel.INFO)
    exito = models.BooleanField(default=False)
    verificado = models.BooleanField(default=False)
    status_code = models.PositiveIntegerField(default=0)
    mensaje = models.CharField(max_length=500, blank=True, default="")
    pedido = models.ForeignKey(Pedido, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-creado_en"]
        verbose_name = "Evento de integración"
        verbose_name_plural = "Eventos de integración"

    def __str__(self):
        return f"chatfuel · {self.tipo} · {'ok' if self.exito else 'error'}"


class PedidoLinea(models.Model):
    """Un formato de cilindro dentro de un pedido (pedidos con varios formatos)."""

    pedido = models.ForeignKey(Pedido, on_delete=models.CASCADE, related_name="formatos")
    categoria = models.ForeignKey(
        CategoriaCilindro,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    formato = models.CharField(max_length=50, blank=True, default="")
    formato_kg = models.PositiveIntegerField(null=True, blank=True)
    cantidad = models.PositiveIntegerField(default=1)
    descripcion = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        verbose_name = "Formato de pedido"
        verbose_name_plural = "Formatos de pedido"

    def __str__(self):
        return f"{self.pedido_id} · {self.formato or self.formato_kg} x{self.cantidad}"
