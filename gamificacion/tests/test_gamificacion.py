import pytest
from django.db import IntegrityError
from django.utils import timezone
from rest_framework.test import APIClient

from gamificacion.models import EventoGamificacion, Insignia, Misión, NivelConfig, UsuarioInsignia
from gamificacion import services
from inventario import services as inventario_services
from users.models import Rol, User, UserRol, WorkerProfile


@pytest.mark.django_db
class TestNivelConfig:
    def test_obtener_nivel_config_retorna_rango_correcto(self):
        NivelConfig.objects.create(nivel=1, titulo="Novato", xp_minimo=0)
        NivelConfig.objects.create(nivel=2, titulo="Aprendiz", xp_minimo=50)
        config, xp = services.obtener_nivel_actual(User.objects.create_user(email="w1@jorgegas.cl", password="W1pass1234"))
        assert config.nivel == 1
        assert xp == 0

        config2, xp2 = services.obtener_nivel_actual(User.objects.create_user(email="w2@jorgegas.cl", password="W2pass1234"))
        assert config2.nivel == 1

    def test_otorgar_xp_acumula(self):
        user = User.objects.create_user(email="w3@jorgegas.cl", password="W3pass1234")
        profile = WorkerProfile.objects.create(user=user, nombre="Jorge David", cargo="Bodeguero", departamento="Bodega")
        evento = services.otorgar_xp(user, 20, origen_tipo="MISION", origen_id=1, periodo="2026-11-26", monedas=2)
        assert evento.puntos == 20
        profile.refresh_from_db()
        assert int(profile.xp) == 20
        assert int(profile.monedas_gas_coin) == 2


@pytest.mark.django_db
class TestMisiones:
    def test_mision_se_cubre_con_evento(self):
        user = User.objects.create_user(email="w4@jorgegas.cl", password="W4pass1234")
        misión = Misión.objects.create(
            clave="REGISTRO_OPERATIVO",
            titulo="Registro operativo",
            descripcion="Registrar un movimiento validado",
            frecuencia=Misión.Frecuencia.DIARIA,
            metrica=Misión.Metrica.REGISTROS,
            objetivo=1,
            recompensa_xp=10,
            recompensa_monedas=2,
        )
        assert not services._mision_completada(user, misión, misión.frecuencia and __import__("datetime").date(2026, 11, 26))
        EventoGamificacion.objects.create(user=user, tipo="REGISTROS", puntos=0, periodo="2026-11-26")
        assert services._mision_completada(user, misión, __import__("datetime").date(2026, 11, 26))

    def test_mision_no_se_cubre_sin_eventos(self):
        user = User.objects.create_user(email="w5@jorgegas.cl", password="W5pass1234")
        misión = Misión.objects.create(
            clave="REGISTRO_OPERATIVO",
            titulo="Registro operativo",
            descripcion="Registrar un movimiento validado",
            frecuencia=Misión.Frecuencia.DIARIA,
            metrica=Misión.Metrica.REGISTROS,
            objetivo=1,
        )
        from datetime import date
        assert not services._mision_completada(user, misión, date(2026, 11, 26))

    @pytest.mark.parametrize(
        "url",
        [
            "/api/inventario/movimientos/{pk}/validar/",
            "/api/gamificacion/movimientos/{pk}/validar/",
        ],
    )
    def test_la_mision_se_suma_a_quien_hizo_la_tarea_no_a_quien_valida(self, url):
        executor = User.objects.create_user(
            email="ejecutor@jorgegas.cl", password="Password12345!", nombre="Ejecutor"
        )
        validador = User.objects.create_user(
            email="validador@jorgegas.cl", password="Password12345!", nombre="Validador"
        )
        rol, _ = Rol.objects.get_or_create(nombre="ADMINISTRADOR")
        UserRol.objects.create(user=validador, rol=rol)
        misión = Misión.objects.create(
            clave="REGISTRO_DIARIO",
            titulo="Registro diario",
            descripcion="Registrar una operación validada",
            frecuencia=Misión.Frecuencia.DIARIA,
            metrica=Misión.Metrica.REGISTROS,
            objetivo=1,
            recompensa_xp=15,
            recompensa_monedas=3,
        )
        movimiento = inventario_services.registrar_movimiento(
            fecha=timezone.localdate(),
            tipo=inventario_services.TIPO_COMPRA,
            categoria="5KG",
            cantidad=1,
            usuario=executor,
        )
        client = APIClient()
        token = client.post(
            "/api/auth/token/",
            {"email": validador.email, "password": "Password12345!"},
            format="json",
        ).data["access"]
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        assert client.post(url.format(pk=movimiento.pk), {}, format="json").status_code == 200

        assert EventoGamificacion.objects.filter(
            user=executor,
            tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
            origen_id=movimiento.pk,
        ).exists()
        assert EventoGamificacion.objects.filter(
            user=executor,
            tipo=EventoGamificacion.Tipo.MISSION_COMPLETADA,
            origen_tipo="MISION",
            origen_id=misión.pk,
        ).exists()
        assert not EventoGamificacion.objects.filter(
            user=validador,
            tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
        ).exists()

        progreso = services.misiones_con_progreso(executor)
        item = next(p for p in progreso if p["mision"].pk == misión.pk)
        assert item["actual"] == 1
        assert item["completada"] is True
        assert int(WorkerProfile.objects.get(user=executor).xp) >= 15
        assert not WorkerProfile.objects.filter(user=validador, xp__gt=0).exists()

    def test_movimiento_historico_sin_responsable_mantiene_compatibilidad(self):
        from types import SimpleNamespace

        validador = User.objects.create_user(email="hist@jorgegas.cl", password="Password12345!")
        movimiento = SimpleNamespace(pk=999, usuario=None)
        services.registrar_movimiento_validado(validador, movimiento)
        assert EventoGamificacion.objects.filter(
            user=validador,
            tipo=EventoGamificacion.Tipo.MOVIMIENTO_REGISTRADO,
            origen_id=movimiento.pk,
        ).exists()

    def test_inventario_inicial_otorga_xp_y_pjg(self):
        usuario = User.objects.create_user(email="inicial@jorgegas.cl", password="Password12345!")
        mision = Misión.objects.get(clave="00-inventario-inicial")
        inventario_services.registrar_jornada_rapida(
            fecha=timezone.localdate(),
            estado="LLENO",
            filas=[{"categoria": "5KG", "inicial": 4, "compras": 0, "ventas": 0, "mermas": 0}],
            usuario=usuario,
        )
        perfil = WorkerProfile.objects.get(user=usuario)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert EventoGamificacion.objects.filter(
            user=usuario,
            tipo=EventoGamificacion.Tipo.MISSION_COMPLETADA,
            origen_id=mision.pk,
        ).exists()

    def test_recompensa_inventario_inicial_pendiente_se_recupera_sin_duplicar(self):
        from inventario.models import MovimientoInventario

        usuario = User.objects.create_user(email="pendiente@jorgegas.cl", password="Password12345!")
        mision = Misión.objects.get(clave="00-inventario-inicial")
        categoria = inventario_services.obtener_categorias()[0]
        # Registro histórico: el movimiento existe pero nunca se evaluó la misión.
        MovimientoInventario.objects.create(
            fecha=timezone.localdate(),
            tipo=inventario_services.TIPO_ENTRADA,
            categoria=categoria,
            cantidad=2,
            usuario=usuario,
            es_inicial=True,
        )
        assert not WorkerProfile.objects.filter(user=usuario).exists()

        services.sincronizar_recompensas_inventario_inicial(usuario)
        perfil = WorkerProfile.objects.get(user=usuario)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)

        services.sincronizar_recompensas_inventario_inicial(usuario)
        perfil.refresh_from_db()
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert EventoGamificacion.objects.filter(
            user=usuario,
            tipo=EventoGamificacion.Tipo.MISSION_COMPLETADA,
            origen_id=mision.pk,
        ).count() == 1


@pytest.mark.django_db
class TestMisionesOperativas:
    def test_conteo_de_bodega_completa_la_mision(self):
        from inventario.models import ConteoBodega

        usuario = User.objects.create_user(email="conteo@jorgegas.cl", password="Password12345!")
        hoy = timezone.localdate()
        conteo = ConteoBodega.objects.create(fecha=hoy, en_bodega=4, usuario=usuario)
        services.registrar_evento_operativo(
            usuario,
            tipo="CONTEO_BODEGA",
            origen_tipo="CONTEO_BODEGA",
            origen_id=conteo.pk,
            fecha=hoy,
        )
        progreso = services.misiones_con_progreso(usuario)
        item = next(p for p in progreso if p["mision"].clave == "01-contar-bodega")
        assert item["actual"] == 1
        assert item["completada"] is True
        assert EventoGamificacion.objects.filter(
            user=usuario, tipo="CONTEO_BODEGA", origen_id=conteo.pk
        ).exists()

    def test_recarga_y_descarga_completan_la_mision(self):
        from flota.models import Camion
        from inventario.models import ConteoBodega
        from inventario.services import TIPO_ENTRADA, agregar_salida_camion, registrar_movimiento

        usuario = User.objects.create_user(email="camiones@jorgegas.cl", password="Password12345!")
        hoy = timezone.localdate()
        camion = Camion.objects.create(patente="ABC123")
        conteo = ConteoBodega.objects.create(fecha=hoy, usuario=usuario)

        salida = agregar_salida_camion(
            conteo_id=conteo.pk,
            camion_id=camion.pk,
            cantidad=2,
            usuario=usuario,
        )
        descarga = registrar_movimiento(
            fecha=hoy,
            tipo=TIPO_ENTRADA,
            categoria="5KG",
            cantidad=1,
            usuario=usuario,
        )
        progreso = services.misiones_con_progreso(usuario)
        item = next(p for p in progreso if p["mision"].clave == "03-recarga-descarga-camiones")
        assert item["actual"] == 2
        assert item["completada"] is True
        assert EventoGamificacion.objects.filter(
            user=usuario, tipo="CAMION_RECARGA", origen_id=salida.pk
        ).exists()
        assert EventoGamificacion.objects.filter(
            user=usuario, tipo="CAMION_DESCARGA", origen_id=descarga.pk
        ).exists()

    def test_dos_recargas_no_completan_la_mision(self):
        from flota.models import Camion
        from inventario.models import ConteoBodega
        from inventario.services import agregar_salida_camion

        usuario = User.objects.create_user(email="solo-recargas@jorgegas.cl", password="Password12345!")
        hoy = timezone.localdate()
        camion = Camion.objects.create(patente="XYZ789")
        conteo = ConteoBodega.objects.create(fecha=hoy, usuario=usuario)
        agregar_salida_camion(conteo_id=conteo.pk, camion_id=camion.pk, cantidad=1, usuario=usuario)
        agregar_salida_camion(conteo_id=conteo.pk, camion_id=camion.pk, cantidad=1, usuario=usuario)

        progreso = services.misiones_con_progreso(usuario)
        item = next(p for p in progreso if p["mision"].clave == "03-recarga-descarga-camiones")
        assert item["actual"] == 1
        assert item["completada"] is False


@pytest.mark.django_db
class TestInsignias:
    def test_concedir_insignia(self):
        user = User.objects.create_user(email="w6@jorgegas.cl", password="W6pass1234")
        insignia = Insignia.objects.create(
            clave="PRIMER_MOVIMIENTO",
            titulo="Primera Operación",
            descripcion="Registró su primer movimiento validado",
            icono="rocket",
            criterio={"tipo": "movimientos", "valor": 1},
        )
        assert not UsuarioInsignia.objects.filter(user=user, insignia=insignia).exists()
        # Simular evento de movimiento.
        EventoGamificacion.objects.create(user=user, tipo="MOVIMIENTO_REGISTRADO", puntos=0, periodo="2026-11-26")
        concedidas = services.evaluar_insignias(user)
        assert insignia in concedidas
        assert UsuarioInsignia.objects.filter(user=user, insignia=insignia).exists()


@pytest.mark.django_db
class TestProgresoVisual:
    def test_rango_y_progreso_usan_xp_existente(self):
        NivelConfig.objects.create(nivel=1, titulo="Recluta", xp_minimo=0)
        NivelConfig.objects.create(nivel=2, titulo="Aprendiz", xp_minimo=50)
        user = User.objects.create_user(email="w7@jorgegas.cl", password="W7pass1234")
        profile = WorkerProfile.objects.create(user=user, nombre="Jorge", xp=25)
        datos = services.progreso_nivel(profile)
        assert datos["rango"] == "Recluta"
        assert datos["nivel_siguiente"] == 2
        assert datos["progreso"] == 50

    def test_rango_predeterminado_sin_catalogo(self):
        user = User.objects.create_user(email="w8@jorgegas.cl", password="W8pass1234")
        profile = WorkerProfile.objects.create(user=user, nombre="Jorge", xp=0)
        datos = services.progreso_nivel(profile)
        assert datos["rango"] == "Recluta"
        assert datos["xp_actual"] == 0
        assert profile.xp == 0


@pytest.mark.django_db
class TestMisionesFotos:
    def test_foto_de_perfil_da_xp_y_pjg_una_sola_vez(self):
        user = User.objects.create_user(email="foto-perfil@jorgegas.cl", password="Password12345!")
        mision = Misión.objects.get(clave="04-foto-perfil")

        services.registrar_foto_perfil(user)
        perfil = WorkerProfile.objects.get(user=user)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert EventoGamificacion.objects.filter(
            user=user, tipo=EventoGamificacion.Tipo.FOTO_PERFIL, periodo=services.PERIODO_UNICO
        ).count() == 1

        services.registrar_foto_perfil(user)
        perfil.refresh_from_db()
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)

    def test_foto_de_camion_da_xp_y_pjg_una_sola_vez(self):
        from flota.models import Camion

        user = User.objects.create_user(email="foto-camion@jorgegas.cl", password="Password12345!")
        mision = Misión.objects.get(clave="05-foto-camion")
        camion = Camion.objects.create(patente="XYZ789")

        services.registrar_foto_camion(user, camion)
        perfil = WorkerProfile.objects.get(user=user)
        assert int(perfil.xp) == int(mision.recompensa_xp)
        assert int(perfil.monedas_gas_coin) == int(mision.recompensa_monedas)
        assert EventoGamificacion.objects.filter(
            user=user, tipo=EventoGamificacion.Tipo.FOTO_CAMION, origen_id=camion.pk
        ).count() == 1

        services.registrar_foto_camion(user, camion)
        perfil.refresh_from_db()
        assert int(perfil.xp) == int(mision.recompensa_xp)

        progreso = services.misiones_con_progreso(user)
        item = next(p for p in progreso if p["mision"].pk == mision.pk)
        assert item["completada"] is True
        assert item["periodo"] == services.PERIODO_UNICO


@pytest.mark.django_db
class TestMisionesAsignadas:
    def test_mision_de_fotos_de_camion_solo_aparece_para_gustavo(self):
        from flota.models import Camion

        gustavo = User.objects.create_user(
            email="gustavo.bodega@jorgegas.cl", password="Password12345!", nombre="Gustavo"
        )
        otro = User.objects.create_user(email="otro-mision@jorgegas.cl", password="Password12345!")
        mision = Misión.objects.get(clave="05-foto-camion")
        mision.usuario = gustavo
        mision.save(update_fields=["usuario"])

        progreso_gustavo = services.misiones_con_progreso(gustavo)
        progreso_otro = services.misiones_con_progreso(otro)
        assert any(p["mision"].pk == mision.pk for p in progreso_gustavo)
        assert not any(p["mision"].pk == mision.pk for p in progreso_otro)

        camion = Camion.objects.create(patente="GUS123")
        services.registrar_foto_camion(otro, camion)
        assert not WorkerProfile.objects.filter(user=otro, xp__gt=0).exists()

        services.registrar_foto_camion(gustavo, camion)
        assert int(WorkerProfile.objects.get(user=gustavo).xp) >= int(mision.recompensa_xp)

    def test_crear_gustavo_le_asigna_la_mision_de_fotos(self):
        from users.services import asegurar_usuario_gustavo

        gustavo, _creado = asegurar_usuario_gustavo("Password12345!")
        mision = Misión.objects.get(clave="05-foto-camion")
        assert mision.usuario_id == gustavo.pk
