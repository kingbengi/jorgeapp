"""Envío de correos transaccionales de JorgeGas.

En Render Free los puertos SMTP (25, 465 y 587) están bloqueados, por lo que
se admiten proveedores con API HTTP: Brevo, Resend y SendGrid. El proveedor
se elige con ``JORGEGAS_EMAIL_PROVIDER`` o, si no se define, por la primera
API key presente en el entorno. Sin configuración, ``console`` imprime el
mensaje en los logs del servidor (útil en desarrollo).
"""

from __future__ import annotations

import json
import logging
from email.utils import parseaddr
from urllib import error, request

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


class ErrorEnvioCorreo(Exception):
    """El proveedor de correo rechazó el mensaje o no está configurado."""


def _remitente() -> tuple[str, str]:
    nombre, correo = parseaddr(settings.DEFAULT_FROM_EMAIL)
    if not correo:
        raise ErrorEnvioCorreo(
            "Configura JORGEGAS_EMAIL_FROM con un remitente válido."
        )
    return nombre or "JorgeGas", correo


def _post_json(url: str, headers: dict, payload: dict) -> None:
    datos = json.dumps(payload).encode("utf-8")
    solicitud = request.Request(
        url,
        data=datos,
        method="POST",
        headers={"Content-Type": "application/json", **headers},
    )
    try:
        with request.urlopen(solicitud, timeout=15) as respuesta:
            respuesta.read()
    except error.HTTPError as exc:
        detalle = exc.read().decode("utf-8", errors="replace")[:500]
        raise ErrorEnvioCorreo(
            f"El proveedor de correo respondió {exc.code}: {detalle}"
        ) from exc
    except error.URLError as exc:
        raise ErrorEnvioCorreo(
            f"No se pudo conectar con el proveedor de correo: {exc.reason}"
        ) from exc


def _enviar_brevo(destinatario: str, asunto: str, texto: str) -> None:
    nombre, correo = _remitente()
    _post_json(
        "https://api.brevo.com/v3/smtp/email",
        {"api-key": settings.BREVO_API_KEY, "Accept": "application/json"},
        {
            "sender": {"name": nombre, "email": correo},
            "to": [{"email": destinatario}],
            "subject": asunto,
            "textContent": texto,
        },
    )


def _enviar_resend(destinatario: str, asunto: str, texto: str) -> None:
    _post_json(
        "https://api.resend.com/emails",
        {"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
        {
            "from": settings.DEFAULT_FROM_EMAIL,
            "to": [destinatario],
            "subject": asunto,
            "text": texto,
        },
    )


def _enviar_sendgrid(destinatario: str, asunto: str, texto: str) -> None:
    nombre, correo = _remitente()
    _post_json(
        "https://api.sendgrid.com/v3/mail/send",
        {"Authorization": f"Bearer {settings.SENDGRID_API_KEY}"},
        {
            "personalizations": [{"to": [{"email": destinatario}]}],
            "from": {"email": correo, "name": nombre},
            "subject": asunto,
            "content": [{"type": "text/plain", "value": texto}],
        },
    )


def enviar_correo(destinatario: str, asunto: str, texto: str) -> None:
    """Envía un correo con el proveedor configurado.

    Lanza ``ErrorEnvioCorreo`` si el mensaje no pudo entregarse.
    """

    proveedor = (getattr(settings, "EMAIL_PROVIDER", "console") or "console").lower()

    if proveedor == "console":
        logger.info(
            "Correo para %s (%s):\n%s", destinatario, asunto, texto
        )
        return

    if proveedor == "smtp":
        if not settings.EMAIL_HOST:
            raise ErrorEnvioCorreo("Configura DJANGO_EMAIL_HOST para enviar por SMTP.")
        send_mail(
            asunto,
            texto,
            settings.DEFAULT_FROM_EMAIL,
            [destinatario],
            fail_silently=False,
        )
        return

    if proveedor == "brevo":
        if not settings.BREVO_API_KEY:
            raise ErrorEnvioCorreo("Falta la variable BREVO_API_KEY.")
        _enviar_brevo(destinatario, asunto, texto)
        return

    if proveedor == "resend":
        if not settings.RESEND_API_KEY:
            raise ErrorEnvioCorreo("Falta la variable RESEND_API_KEY.")
        _enviar_resend(destinatario, asunto, texto)
        return

    if proveedor == "sendgrid":
        if not settings.SENDGRID_API_KEY:
            raise ErrorEnvioCorreo("Falta la variable SENDGRID_API_KEY.")
        _enviar_sendgrid(destinatario, asunto, texto)
        return

    raise ErrorEnvioCorreo(f"Proveedor de correo desconocido: {proveedor}")
