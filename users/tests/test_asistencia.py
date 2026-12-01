from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from auditoria.models import AuditoriaLog
from gamificacion import services as gamificacion_services
from gamificacion.models import EventoGamificacion
from users.models import AsistenciaDiaria, Rol, User, UserRol


@pytest.mark.django_db
class AsistenciaDiariaTests(APITestCase):
    def setUp(self):
        self.usuario = User.objects.create_user(
            email="asistencia@jorgegas.cl",
            password="Password12345!",
            nombre="Operario",
        )
        self.autenticar(self.usuario)

    def autenticar(self, usuario):
        token = self.client.post(
            "/api/auth/token/",
            {"email": usuario.email, "password": "Password12345!"},
            format="json",
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_reportar_asistencia_completa_la_mision_y_audita(self):
        hoy = timezone.localdate()
        respuesta = self.client.post(
            "/api/users/asistencia/",
            {"fecha": hoy.isoformat(), "estado": "PRESENTE", "observaciones": "Jornada normal"},
            format="json",
        )
        assert respuesta.status_code == status.HTTP_201_CREATED
        assert AsistenciaDiaria.objects.filter(user=self.usuario, fecha=hoy).count() == 1
        assert EventoGamificacion.objects.filter(
            user=self.usuario, tipo="ASISTENCIA_DIARIA", periodo=hoy.isoformat()
        ).exists()
        assert AuditoriaLog.objects.filter(
            usuario=self.usuario, accion="REGISTRO_ASISTENCIA_DIARIA"
        ).exists()
        progreso = gamificacion_services.misiones_con_progreso(self.usuario)
        mision = next(p for p in progreso if p["mision"].clave == "02-reporte-asistencia-diario")
        assert mision["completada"] is True

    def test_reenvio_del_mismo_dia_actualiza_sin_duplicar(self):
        hoy = timezone.localdate()
        primera = self.client.post(
            "/api/users/asistencia/",
            {"fecha": hoy.isoformat(), "estado": "PRESENTE"},
            format="json",
        )
        segunda = self.client.post(
            "/api/users/asistencia/",
            {"fecha": hoy.isoformat(), "estado": "JUSTIFICADO", "observaciones": "Permiso médico"},
            format="json",
        )
        assert primera.status_code == status.HTTP_201_CREATED
        assert segunda.status_code == status.HTTP_200_OK
        asistencia = AsistenciaDiaria.objects.get(user=self.usuario, fecha=hoy)
        assert asistencia.estado == "JUSTIFICADO"
        assert asistencia.observaciones == "Permiso médico"
        assert EventoGamificacion.objects.filter(
            user=self.usuario, tipo="ASISTENCIA_DIARIA"
        ).count() == 1

    def test_rechaza_fecha_futura(self):
        manana = timezone.localdate() + timedelta(days=1)
        respuesta = self.client.post(
            "/api/users/asistencia/",
            {"fecha": manana.isoformat(), "estado": "PRESENTE"},
            format="json",
        )
        assert respuesta.status_code == status.HTTP_400_BAD_REQUEST
        assert "fecha" in respuesta.data

    def test_usuario_solo_ve_su_propio_reporte(self):
        hoy = timezone.localdate()
        otro = User.objects.create_user(email="otro@jorgegas.cl", password="Password12345!")
        AsistenciaDiaria.objects.create(user=otro, fecha=hoy, estado="PRESENTE")
        self.client.post(
            "/api/users/asistencia/",
            {"fecha": hoy.isoformat(), "estado": "PRESENTE"},
            format="json",
        )
        respuesta = self.client.get("/api/users/asistencia/", format="json")
        assert respuesta.status_code == status.HTTP_200_OK
        assert all(item["id"] is not None for item in respuesta.data)
        assert len(respuesta.data) == 1

    def test_administrador_puede_filtrar_por_usuario(self):
        hoy = timezone.localdate()
        admin = User.objects.create_user(
            email="admin-asistencia@jorgegas.cl", password="Password12345!"
        )
        rol, _ = Rol.objects.get_or_create(nombre="ADMINISTRADOR")
        UserRol.objects.create(user=admin, rol=rol)
        admin.is_superuser = True
        admin.save()
        AsistenciaDiaria.objects.create(user=self.usuario, fecha=hoy, estado="PRESENTE")
        self.autenticar(admin)
        respuesta = self.client.get(
            f"/api/users/asistencia/?usuario={self.usuario.pk}", format="json"
        )
        assert respuesta.status_code == status.HTTP_200_OK
        assert len(respuesta.data) == 1
        assert respuesta.data[0]["estado"] == "PRESENTE"
