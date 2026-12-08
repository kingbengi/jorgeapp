import pytest
from django.test import Client
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Rol, User, UserRol, WorkerProfile


@pytest.mark.django_db
class AuthEndpointsTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin@jorgegas.cl", password="Admin12345!", nombre="Admin"
        )
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save()
        self.rol_admin = Rol.objects.create(nombre="ADMIN")
        UserRol.objects.create(user=self.admin, rol=self.rol_admin)

    def obtener_tokens(self, email="admin@jorgegas.cl", password="Admin12345!"):
        return self.client.post(
            "/api/auth/token/",
            {"email": email, "password": password},
            format="json",
        )

    def autenticar(self):
        token = self.obtener_tokens().data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return token

    def test_obtain_token_con_credentials_validas(self):
        response = self.obtener_tokens()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_login_incluye_datos_y_roles_del_usuario(self):
        response = self.obtener_tokens()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["user"],
            {
                "id": self.admin.id,
                "email": self.admin.email,
                "nombre": "Admin",
                "roles": ["ADMIN"],
                "es_gustavo": False,
                "es_loreto": False,
            },
        )

    def test_login_es_insensible_a_mayusculas(self):
        response = self.obtener_tokens(email="ADMIN@JORGEGAS.CL")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_login_rechaza_password_invalida(self):
        response = self.obtener_tokens(password="incorrecta-123")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_rechaza_usuario_inactivo(self):
        self.admin.is_active = False
        self.admin.save()
        response = self.obtener_tokens()
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn("incorrectos", response.data["detail"])

    def test_me_requiere_autenticacion(self):
        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_con_token_valido(self):
        self.autenticar()
        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["email"], "admin@jorgegas.cl")
        self.assertEqual(response.data["roles"], ["ADMIN"])

    def test_logout_invalida_el_token_de_actualizacion(self):
        tokens = self.obtener_tokens().data
        response = self.client.post(
            "/api/auth/logout/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        respuesta_refresh = self.client.post(
            "/api/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(respuesta_refresh.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_rota_el_token_de_actualizacion(self):
        tokens = self.obtener_tokens().data
        respuesta_refresh = self.client.post(
            "/api/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(respuesta_refresh.status_code, status.HTTP_200_OK)
        self.assertNotEqual(respuesta_refresh.data["refresh"], tokens["refresh"])

        reintento = self.client.post(
            "/api/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(reintento.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_cambiar_password_valida_actual_y_nueva(self):
        self.autenticar()
        respuesta_actual_incorrecta = self.client.post(
            "/api/auth/password/",
            {"password_actual": "otra-clave-123", "password_nueva": "Nueva12345!"},
            format="json",
        )
        self.assertEqual(respuesta_actual_incorrecta.status_code, status.HTTP_400_BAD_REQUEST)

        respuesta_debil = self.client.post(
            "/api/auth/password/",
            {"password_actual": "Admin12345!", "password_nueva": "123"},
            format="json",
        )
        self.assertEqual(respuesta_debil.status_code, status.HTTP_400_BAD_REQUEST)

        respuesta = self.client.post(
            "/api/auth/password/",
            {"password_actual": "Admin12345!", "password_nueva": "Nueva12345!"},
            format="json",
        )
        self.assertEqual(respuesta.status_code, status.HTTP_200_OK)

        self.client.credentials()
        self.assertEqual(self.obtener_tokens().status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            self.obtener_tokens(password="Nueva12345!").status_code, status.HTTP_200_OK
        )

    def test_listado_de_usuarios_requiere_administrador(self):
        User.objects.create_user(
            email="bodeguero@jorgegas.cl", password="Bodeguero123!", nombre="Bodeguero"
        )
        self.assertEqual(
            self.client.get("/api/users/").status_code, status.HTTP_401_UNAUTHORIZED
        )

        token = self.obtener_tokens(
            email="bodeguero@jorgegas.cl", password="Bodeguero123!"
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.get("/api/users/").status_code, status.HTTP_403_FORBIDDEN)

    def test_perfil_expone_rango_y_progreso_informativo(self):
        WorkerProfile.objects.create(user=self.admin, nombre="Admin", nivel=1, xp=0)
        self.autenticar()
        respuesta = self.client.get("/api/gamificacion/perfil/")
        self.assertEqual(respuesta.status_code, status.HTTP_200_OK)
        self.assertEqual(respuesta.data["rango"], "Recluta")
        self.assertEqual(respuesta.data["progreso_nivel"]["xp_actual"], 0)

    def test_login_admin_muestra_identidad_y_texto_de_bienvenida(self):
        respuesta = Client().get("/admin/login/")
        self.assertEqual(respuesta.status_code, 200)
        contenido = respuesta.content.decode()
        self.assertIn("Bienvenido a JorgeGas", contenido)
        self.assertIn("Tu progreso comienza aquí", contenido)
