from django.db import models


class Pedido(models.Model):
    """Pedido recibido desde un canal externo (hoy: Chatfuel).

    Los campos normalizados (``nombre``, ``telefono``, ``producto``…) son los
    que usa la operación; el cuerpo original completo queda en ``datos`` para
    no perder ningún campo que el canal envíe con otro nombre.
    """

    class Estado(models.TextChoices):
        RECIBIDO = "RECIBIDO", "Recibido"

    origen = models.CharField(max_length=30, default="chatfuel")
    estado = models.CharField(
        max_length=20,
        choices=Estado.choices,
        default=Estado.RECIBIDO,
    )
    nombre = models.CharField(max_length=255, blank=True, default="")
    telefono = models.CharField(max_length=40, blank=True, default="")
    correo = models.EmailField(blank=True, default="")
    direccion = models.CharField(max_length=255, blank=True, default="")
    comuna = models.CharField(max_length=120, blank=True, default="")
    producto = models.CharField(max_length=255, blank=True, default="")
    cantidad = models.PositiveIntegerField(null=True, blank=True)
    notas = models.TextField(blank=True, default="")
    external_id = models.CharField(
        max_length=120,
        blank=True,
        default="",
        db_index=True,
        help_text="ID externo si el canal lo envía (usuario/conversación/pedido).",
    )
    datos = models.JSONField(
        default=dict,
        blank=True,
        help_text="Cuerpo JSON original recibido, campo por campo.",
    )
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-creado_en"]
        verbose_name = "Pedido"
        verbose_name_plural = "Pedidos"

    def __str__(self):
        identificador = self.nombre or self.telefono or self.producto
        return f"Pedido #{self.pk} · {identificador}".strip()
