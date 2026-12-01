from datetime import timedelta

import pytest
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import AuditoriaLog
from gamificacion.models import EventoGamificacion
from inventario import services
from inventario.models import InventarioDiario, MovimientoInventario
from users.models import Rol, User, UserRol, WorkerProfile


def _usuario(email, admin=False, password="Password12345!"):
    user = User.objects.create_user(email=email, password=password, nombre="Bodeguero")
    if admin:
        rol, _ = Rol.objects.get_or_create(nombre="ADMIN")
        UserRol.objects.create(user=user, rol=rol)
    return user


def _cliente(email="bodega@jorgegas.cl", password="Password12345!"):
    client = APIClient()
    token = client.post(
        "/api/auth/token/", {"email": email, "password": password}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


@pytest.fixture
def bodeguero():
    return _usuario("bodega@jorgegas.cl")


@pytest.fixture
def administrador():
    return _usuario("admin-bodega@jorgegas.cl", admin=True, password="Admin12345!")


def _fila(detalle, slug="5KG"):
    return next(f for f in detalle["categorias"] if f["categoria"] == slug)


@pytest.mark.django_db
class TestControlBodega:

    def test_saldos_independientes_por_categoria_y_estado(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=4, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_COMPRA,
            categoria="5KG",
            cantidad=2,
            estado=services.ESTADO_VACIO,
            usuario=bodeguero,
        )

        detalle = services.detalle_inventario(hoy)
        fila = _fila(detalle)
        assert fila["final_lleno"] == 4
        assert fila["final_vacio"] == 2
        assert fila["final"] == 6
        assert detalle["saldos"]["5KG"] == {"LLENO": 4, "VACIO": 2, "TOTAL": 6}

        response = _cliente().get("/api/inventario/saldos/")
        assert response.status_code == 200
        assert response.data["saldos"]["5KG"]["VACIO"] == 2

    def test_venta_con_intercambio_descuenta_llenos_y_aumenta_vacios(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=3, usuario=bodeguero
        )
        venta = services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_VENTA,
            categoria="5KG",
            cantidad=2,
            recuperacion=1,
            usuario=bodeguero,
        )
        assert venta.estado == services.ESTADO_LLENO
        assert venta.recuperacion == 1
        assert venta.estado_recuperacion == services.ESTADO_VACIO

        fila = _fila(services.detalle_inventario(hoy))
        assert fila["ventas"] == 2
        assert fila["recuperaciones"] == 1
        assert fila["final_lleno"] == 1
        assert fila["final_vacio"] == 1
        assert fila["final"] == 2

    def test_venta_sin_recuperacion_no_genera_vacios(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="11KG", cantidad=2, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_VENTA, categoria="11KG", cantidad=1, usuario=bodeguero
        )
        fila = _fila(services.detalle_inventario(hoy), "11KG")
        assert fila["final_lleno"] == 1
        assert fila["final_vacio"] == 0
        assert fila["recuperaciones"] == 0

    def test_recuperacion_no_puede_superar_cilindros_entregados(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=2, usuario=bodeguero
        )
        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=hoy,
                tipo=services.TIPO_VENTA,
                categoria="5KG",
                cantidad=1,
                recuperacion=2,
                usuario=bodeguero,
            )
        assert MovimientoInventario.objects.count() == 1

    def test_canje_con_proveedor_no_asume_cantidades_equivalentes(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="15KG", cantidad=5, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_ENTRADA,
            categoria="15KG",
            cantidad=2,
            estado=services.ESTADO_VACIO,
            usuario=bodeguero,
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_CANJE,
            categoria="15KG",
            cantidad=3,
            estado=services.ESTADO_LLENO,
            recuperacion=4,
            estado_recuperacion=services.ESTADO_VACIO,
            usuario=bodeguero,
            observaciones="Entrega 3 llenos, recibe 4 vacíos",
        )
        fila = _fila(services.detalle_inventario(hoy), "15KG")
        assert fila["final_lleno"] == 2
        assert fila["final_vacio"] == 6

        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_CANJE,
            categoria="15KG",
            cantidad=2,
            estado=services.ESTADO_VACIO,
            recuperacion=1,
            estado_recuperacion=services.ESTADO_LLENO,
            usuario=bodeguero,
        )
        fila = _fila(services.detalle_inventario(hoy), "15KG")
        assert fila["final_lleno"] == 3
        assert fila["final_vacio"] == 4

    def test_salida_de_vacios_sin_stock_se_rechaza(self, bodeguero):
        hoy = timezone.localdate()
        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=hoy,
                tipo=services.TIPO_CANJE,
                categoria="45KG",
                cantidad=2,
                estado=services.ESTADO_VACIO,
                recuperacion=1,
                estado_recuperacion=services.ESTADO_LLENO,
                usuario=bodeguero,
            )
        assert MovimientoInventario.objects.count() == 0

    def test_continuidad_diaria_por_estado(self, bodeguero):
        ayer = timezone.localdate() - timedelta(days=1)
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=ayer, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=3, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=ayer,
            tipo=services.TIPO_DEVOLUCION,
            categoria="5KG",
            cantidad=2,
            estado=services.ESTADO_VACIO,
            usuario=bodeguero,
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_VENTA,
            categoria="5KG",
            cantidad=1,
            recuperacion=1,
            usuario=bodeguero,
        )
        fila = _fila(services.detalle_inventario(hoy))
        assert fila["inicial_lleno"] == 3
        assert fila["inicial_vacio"] == 2
        assert fila["final_lleno"] == 2
        assert fila["final_vacio"] == 3

    def test_correccion_admin_recalcula_dias_posteriores(self, bodeguero, administrador):
        ayer = timezone.localdate() - timedelta(days=1)
        hoy = timezone.localdate()
        compra = services.registrar_movimiento(
            fecha=ayer, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=4, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_VENTA,
            categoria="5KG",
            cantidad=2,
            recuperacion=1,
            usuario=bodeguero,
        )

        services.editar_movimiento(
            compra.pk, cantidad=2, usuario_admin=administrador, observaciones="Corrección de bodega"
        )
        fila = _fila(services.detalle_inventario(hoy))
        assert fila["inicial_lleno"] == 2
        assert fila["final_lleno"] == 0
        assert fila["final_vacio"] == 1
        assert AuditoriaLog.objects.filter(entidad="MOVIMIENTO", entidad_id=str(compra.pk)).exists()

    def test_correccion_que_genera_negativo_se_revierte(self, bodeguero, administrador):
        hoy = timezone.localdate()
        compra = services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=2, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_VENTA, categoria="5KG", cantidad=2, usuario=bodeguero
        )
        with pytest.raises(ValidationError):
            services.editar_movimiento(compra.pk, cantidad=1, usuario_admin=administrador)
        compra.refresh_from_db()
        assert compra.cantidad == 2
        assert _fila(services.detalle_inventario(hoy))["final_lleno"] == 0

    def test_cierre_registra_saldos_y_conteo_fisico_con_diferencias(self, bodeguero):
        hoy = timezone.localdate()
        services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=3, usuario=bodeguero
        )
        services.registrar_movimiento(
            fecha=hoy,
            tipo=services.TIPO_ENTRADA,
            categoria="5KG",
            cantidad=1,
            estado=services.ESTADO_VACIO,
            usuario=bodeguero,
        )
        cierre = services.cerrar_jornada(
            fecha=hoy,
            usuario=bodeguero,
            observaciones="Conteo del turno",
            conteo_fisico={"5KG": {"LLENO": 2, "VACIO": 1}},
        )
        assert cierre.estado == InventarioDiario.Estado.CERRADA
        assert cierre.finales["5KG"] == 4
        assert cierre.saldos["5KG"]["LLENO"] == 3
        assert cierre.conteo_fisico["5KG"]["VACIO"] == 1

        log = AuditoriaLog.objects.filter(entidad="INVENTARIO", entidad_id=str(cierre.pk)).first()
        assert log.resultado == "CON_DIFERENCIAS"
        assert log.detalle["diferencias"]["5KG"]["LLENO"] == -1

    def test_movimientos_historicos_compatibles(self, bodeguero):
        hoy = timezone.localdate()
        movimiento = services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=3, usuario=bodeguero
        )
        assert movimiento.estado == services.ESTADO_LLENO
        assert movimiento.recuperacion == 0
        assert movimiento.estado_recuperacion == services.ESTADO_VACIO

        fila = _fila(services.detalle_inventario(hoy))
        assert fila["final"] == 3
        assert fila["final_lleno"] == 3
        assert fila["final_vacio"] == 0

        response = _cliente().post(
            "/api/inventario/movimientos/",
            {
                "fecha": hoy.isoformat(),
                "tipo": "COMPRA",
                "categoria": "5KG",
                "cantidad": 1,
            },
            format="json",
        )
        assert response.status_code == 201
        assert response.data["estado"] == "LLENO"
        assert response.data["recuperacion"] == 0

    def test_operacion_compuesta_invalida_es_atomica(self, bodeguero):
        hoy = timezone.localdate()
        total_movimientos = MovimientoInventario.objects.count()
        total_logs = AuditoriaLog.objects.count()

        with pytest.raises(ValidationError):
            services.registrar_movimiento(
                fecha=hoy,
                tipo=services.TIPO_VENTA,
                categoria="5KG",
                cantidad=1,
                recuperacion=2,
                usuario=bodeguero,
            )
        assert MovimientoInventario.objects.count() == total_movimientos
        assert AuditoriaLog.objects.count() == total_logs

    def test_endpoint_registra_canje_con_estados_y_recuperacion(self, bodeguero):
        client = _cliente()
        hoy = timezone.localdate().isoformat()
        assert client.post(
            "/api/inventario/movimientos/",
            {"fecha": hoy, "tipo": "COMPRA", "categoria": "5KG", "cantidad": 4},
            format="json",
        ).status_code == 201

        response = client.post(
            "/api/inventario/movimientos/",
            {
                "fecha": hoy,
                "tipo": "CANJE",
                "categoria": "5KG",
                "cantidad": 2,
                "estado": "LLENO",
                "recuperacion": 3,
                "estado_recuperacion": "VACIO",
            },
            format="json",
        )
        assert response.status_code == 201
        assert response.data["recuperacion"] == 3
        assert response.data["estado_recuperacion"] == "VACIO"
        assert response.data["deltas"] == {"LLENO": -2, "VACIO": 3}

        fila = _fila(services.detalle_inventario(timezone.localdate()))
        assert fila["final_lleno"] == 2
        assert fila["final_vacio"] == 3

    def test_validacion_y_edicion_no_duplican_premios(self, bodeguero, administrador):
        hoy = timezone.localdate()
        movimiento = services.registrar_movimiento(
            fecha=hoy, tipo=services.TIPO_COMPRA, categoria="5KG", cantidad=1, usuario=bodeguero
        )
        client = _cliente()
        for _ in range(2):
            response = client.post(
                f"/api/gamificacion/movimientos/{movimiento.pk}/validar/", {}, format="json"
            )
            assert response.status_code == 200

        services.editar_movimiento(
            movimiento.pk, cantidad=2, usuario_admin=administrador
        )
        response = client.post(
            f"/api/gamificacion/movimientos/{movimiento.pk}/validar/", {}, format="json"
        )
        assert response.status_code == 200

        assert (
            EventoGamificacion.objects.filter(
                user=bodeguero, tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO
            ).count()
            == 1
        )
        assert (
            EventoGamificacion.objects.filter(
                user=bodeguero, tipo=EventoGamificacion.Tipo.XP_OTORGADO
            ).count()
            == 1
        )
        perfil = WorkerProfile.objects.get(user=bodeguero)
        assert int(perfil.xp) == 10
        assert int(perfil.monedas_gas_coin) == 2
