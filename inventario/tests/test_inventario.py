from datetime import date, timedelta

import pytest
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from auditoria import services as servicios_auditoria
from gamificacion import services as servicios_gamificacion
from gamificacion.models import EventoGamificacion
from inventario import services
from inventario.models import CategoriaCilindro, InventarioDiario, MovimientoInventario
from users.models import Rol, User, UserRol, WorkerProfile


def _crear_usuario(email, admin=False, password="Password12345!"):
    user = User.objects.create_user(email=email, password=password, nombre="Operario")
    if admin:
        rol, _ = Rol.objects.get_or_create(nombre="ADMIN")
        UserRol.objects.create(user=user, rol=rol)
    return user


def _cliente_autenticado(email="bodeguero@jorgegas.cl", password="Password12345!"):
    client = APIClient()
    token = client.post(
        "/api/auth/token/",
        {"email": email, "password": password},
        format="json",
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


@pytest.fixture
def bodeguero():
    return _crear_usuario("bodeguero@jorgegas.cl")


@pytest.fixture
def administrador():
    return _crear_usuario("admin@jorgegas.cl", admin=True, password="Admin12345!")


@pytest.mark.django_db
class TestCategorias:
    def test_categorias_por_definicion(self):
        categorias = services.obtener_categorias()
        slugs = sorted(c.slug for c in categorias)
        assert slugs == ["11KG", "15KG", "45KG", "5KG"]
        assert CategoriaCilindro.objects.filter(slug="5KG").exists()
        assert CategoriaCilindro.objects.filter(slug="11KG").exists()
        assert CategoriaCilindro.objects.filter(slug="15KG").exists()
        assert CategoriaCilindro.objects.filter(slug="45KG").exists()


@pytest.mark.django_db
class TestRegistroMovimientos:
    def test_compra_registra_final(self, bodeguero):
        movimiento = services.registrar_movimiento(
            fecha=timezone.localdate(),
            tipo=services.TIPO_COMPRA,
            categoria="5KG",
            cantidad=3,
            usuario=bodeguero,
            observaciones="Carga del día",
        )
        assert movimiento.pk is not None
        detalle = services.detalle_inventario(timezone.localdate())
        fila = next(f for f in detalle["categorias"] if f["categoria"] == "5KG")
        assert fila["inicial"] == 0
        assert fila["compras"] == 3
        assert fila["ventas"] == 0
        assert fila["mermas"] == 0
        assert fila["final"] == 3
        assert detalle["inventario"]["final"] == 3

    def test_formula_final_inventario(self, bodeguero):
        services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="11KG", cantidad=2, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_VENTA, categoria="11KG", cantidad=1, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=timezone.localdate(),
            tipo=services.TIPO_MERMA,
            categoria="11KG",
            cantidad=1,
            usuario=bodeguero,
            motivo="Cilindro dañado en carga",
        )
        detalle = services.detalle_inventario(timezone.localdate())
        fila = next(f for f in detalle["categorias"] if f["categoria"] == "11KG")
        assert fila["inicial"] == 0
        assert fila["compras"] == 2
        assert fila["ventas"] == 1
        assert fila["mermas"] == 1
        assert fila["final"] == 0

    def test_venta_con_inventario_insuficiente_rechazada(self, bodeguero):
        services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="15KG", cantidad=2, usuario=bodeguero
        )
        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=timezone.localdate(),
                tipo=services.TIPO_VENTA,
                categoria="15KG",
                cantidad=3,
                usuario=bodeguero,
            )
        assert MovimientoInventario.objects.count() == 1
        detalle = services.detalle_inventario(timezone.localdate())
        fila = next(f for f in detalle["categorias"] if f["categoria"] == "15KG")
        assert fila["final"] == 2

    def test_merma_requiere_motivo(self, bodeguero):
        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=timezone.localdate(),
                tipo=services.TIPO_MERMA,
                categoria="5KG",
                cantidad=1,
                usuario=bodeguero,
                motivo="",
            )

    def test_cantidad_invalida_rechazada(self, bodeguero):
        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=timezone.localdate(),
                tipo=services.TIPO_COMPRA,
                categoria="5KG",
                cantidad=0,
                usuario=bodeguero,
            )


@pytest.mark.django_db
class TestContinuidad:
    def test_final_dia_siguiente_usa_inicial_del_dia_actual(self, bodeguero):
        ayer = timezone.localdate() - timedelta(days=1)
        services.registrar_movimiento(
            fecha=ayer, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=5, usuario=bodeguero
        )
        assert services.detalle_inventario(ayer)["inventario"]["final"] == 5

        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_VENTA, categoria="5KG", cantidad=2, usuario=bodeguero
        )
        detalle_hoy = services.detalle_inventario(hoy)
        fila = next(f for f in detalle_hoy["categorias"] if f["categoria"] == "5KG")
        assert fila["inicial"] == 5
        assert fila["final"] == 3


@pytest.mark.django_db
class TestCierreJornada:
    def test_cerrar_jornada_cierra_y_guarda_final(self, bodeguero):
        services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="45KG", cantidad=4, usuario=bodeguero
        )
        inventario = services.cerrar_jornada(fecha=timezone.localdate(), usuario=bodeguero, observaciones="Jornada sin novedades")
        assert inventario.estado == InventarioDiario.Estado.CERRADA
        assert inventario.finales is not None
        assert inventario.finales["45KG"] == 4

        with pytest.raises(ValidationError):
            services.cerrar_jornada(fecha=timezone.localdate(), usuario=bodeguero, observaciones="Duplicada")

    def test_cerrar_jornada_dia_sin_movimientos(self, administrador):
        inventario = services.cerrar_jornada(fecha=timezone.localdate(), usuario=administrador, observaciones="")
        assert inventario.estado == InventarioDiario.Estado.CERRADA


@pytest.mark.django_db
class TestCorrecciones:
    def test_editar_movimiento_admin_recalcula(self, administrador, bodeguero):
        movimiento = services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="15KG", cantidad=6, usuario=bodeguero
        )
        movimiento_editado = services.editar_movimiento(
            movimiento.pk,
            fecha=timezone.localdate(),
            tipo=services.TIPO_COMPRA,
            categoria="15KG",
            cantidad=2,
            motivo="",
            observaciones="Corrección de carga",
            usuario_admin=administrador,
        )
        assert movimiento_editado.cantidad == 2
        detalle = services.detalle_inventario(timezone.localdate())
        fila = next(f for f in detalle["categorias"] if f["categoria"] == "15KG")
        assert fila["final"] == 2
        assert AuditoriaLog.objects.filter(entidad="MOVIMIENTO", entidad_id=str(movimiento.pk)).exists()

    def test_eliminar_movimiento_admin(self, administrador, bodeguero):
        movimiento = services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="15KG", cantidad=6, usuario=bodeguero
        )
        respuesta = services.eliminar_movimiento(movimiento.pk, usuario_admin=administrador)
        assert respuesta["eliminado"] is True
        assert MovimientoInventario.objects.count() == 0


@pytest.mark.django_db
class TestGamificacionMovimiento:
    def test_validar_movimiento_otorga_xp_y_evento(self, bodeguero):
        movimiento = services.registrar_movimiento(
            fecha=timezone.localdate(), tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=1, usuario=bodeguero
        )
        assert not movimiento.validado
        movimiento.validado = True
        movimiento.save(update_fields=["validado"])
        servicios_gamificacion.registrar_movimiento_validado(bodeguero, movimiento)
        servicios_gamificacion.evaluar_insignias(bodeguero)

        assert EventoGamificacion.objects.filter(
            user=bodeguero, tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO
        ).exists()
        bodeguero_profile = WorkerProfile.objects.get(user=bodeguero)
        assert int(bodeguero_profile.xp) > 0
        assert int(bodeguero_profile.monedas_gas_coin) > 0


@pytest.mark.django_db
class TestEndpointsAPI:
    def test_registrar_compra_endpoint(self, bodeguero):
        client = _cliente_autenticado()
        response = client.post(
            "/api/inventario/movimientos/",
            {
                "fecha": timezone.localdate().isoformat(),
                "tipo": "COMPRA",
                "categoria": "5KG",
                "cantidad": 2,
                "observaciones": "Carga vía API",
            },
            format="json",
        )
        assert response.status_code == 201
        assert response.data["categoria_slug"] == "5KG"

    def test_registrar_venta_endpoint_sin_stock(self, bodeguero):
        client = _cliente_autenticado()
        response = client.post(
            "/api/inventario/movimientos/",
            {
                "fecha": timezone.localdate().isoformat(),
                "tipo": "VENTA",
                "categoria": "5KG",
                "cantidad": 1,
            },
            format="json",
        )
        assert response.status_code == 400

    def test_cerrar_jornada_endpoint_admin(self, administrador):
        client = APIClient()
        token = client.post(
            "/api/auth/token/",
            {"email": "admin@jorgegas.cl", "password": "Admin12345!"},
            format="json",
        ).data["access"]
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        response = client.post(
            "/api/inventario/jornadas/cerrar/",
            {"fecha": timezone.localdate().isoformat()},
            format="json",
        )
        assert response.status_code == 200
        assert response.data["estado"] == "CERRADA"

    def test_cerrar_jornada_endpoint_operario_denegado(self, bodeguero):
        client = _cliente_autenticado()
        response = client.post(
            "/api/inventario/jornadas/cerrar/",
            {"fecha": timezone.localdate().isoformat()},
            format="json",
        )
        assert response.status_code == 403


@pytest.mark.django_db
class TestValidarMovimientoAPI:
    def test_validar_movimiento_endpoint_otorga_xp(self, bodeguero):
        from gamificacion.models import EventoGamificacion

        movimiento = services.registrar_movimiento(
            fecha=timezone.localdate(),
            tipo=services.TIPO_COMPRA,
            categoria="5KG",
            cantidad=1,
            usuario=bodeguero,
        )
        client = _cliente_autenticado()
        response = client.post(f"/api/gamificacion/movimientos/{movimiento.pk}/validar/", {}, format="json")
        assert response.status_code == 200
        movimiento.refresh_from_db()
        assert movimiento.validado is True
        assert EventoGamificacion.objects.filter(
            user=bodeguero,
            tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
            origen_id=movimiento.pk,
        ).exists()
