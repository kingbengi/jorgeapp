import re
from urllib.parse import parse_qs, urlparse

from django.core import mail
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import User


@override_settings(
    EMAIL_PROVIDER="smtp",
    EMAIL_HOST="localhost",
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
)
class ResetPasswordTests(APITestCase):
    def setUp(self):
        mail.outbox.clear()
        self.usuario = User.objects.create_user(
            email="ana@jorgegas.cl", password="ClaveVieja123!", nombre="Ana"
        )

    def solicitar(self, email="ana@jorgegas.cl"):
        return self.client.post(
            "/api/auth/password-reset/", {"email": email}, format="json"
        )

    def enlace(self):
        cuerpo = mail.outbox[0].body
        return re.search(r"https?://\S+", cuerpo).group(0)

    def test_solicitud_envia_enlace_y_permite_cambiar_la_password(self):
        respuesta = self.solicitar()
        self.assertEqual(respuesta.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("ana@jorgegas.cl", mail.outbox[0].to)

        query = parse_qs(urlparse(self.enlace()).query)
        respuesta = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": query["reset_uid"][0],
                "token": query["reset_token"][0],
                "password_nueva": "NuevaClave456!",
            },
            format="json",
        )
        self.assertEqual(respuesta.status_code, status.HTTP_200_OK)
        self.usuario.refresh_from_db()
        self.assertTrue(self.usuario.check_password("NuevaClave456!"))
        self.assertFalse(self.usuario.debe_cambiar_password)

        login = self.client.post(
            "/api/auth/token/",
            {"email": "ana@jorgegas.cl", "password": "NuevaClave456!"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)

    def test_correo_desconocido_no_revela_si_existe(self):
        respuesta = self.solicitar("nadie@jorgegas.cl")
        self.assertEqual(respuesta.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 0)

    def test_token_invalido_no_cambia_la_password(self):
        respuesta = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"uid": "abc", "token": "invalido", "password_nueva": "NuevaClave456!"},
            format="json",
        )
        self.assertEqual(respuesta.status_code, status.HTTP_400_BAD_REQUEST)
        self.usuario.refresh_from_db()
        self.assertTrue(self.usuario.check_password("ClaveVieja123!"))

    def test_password_nueva_debil_es_rechazada(self):
        self.solicitar()
        query = parse_qs(urlparse(self.enlace()).query)
        respuesta = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": query["reset_uid"][0],
                "token": query["reset_token"][0],
                "password_nueva": "123",
            },
            format="json",
        )
        self.assertEqual(respuesta.status_code, status.HTTP_400_BAD_REQUEST)
