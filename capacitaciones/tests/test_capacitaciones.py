import pytest
from rest_framework.test import APIClient

from capacitaciones.models import Certificado, Curso, InscripcionCurso, Leccion, Pregunta
from gamificacion.models import EventoGamificacion, Insignia, UsuarioInsignia
from users.models import Rol, User, UserRol, WorkerProfile

PREFIX = "/api/capacitaciones"


def crear_usuario(email, roles=(), nivel=1):
    user = User.objects.create_user(email=email, password="ClaveSegura123", nombre=email.split("@")[0])
    for nombre in roles:
        rol, _ = Rol.objects.get_or_create(nombre=nombre)
        UserRol.objects.get_or_create(user=user, rol=rol)
    WorkerProfile.objects.create(user=user, nombre=user.nombre, nivel=nivel)
    return user


def crear_curso(**extra):
    datos = {
        "titulo": "Seguridad en bodega",
        "categoria": Curso.Categoria.SEGURIDAD,
        "recompensa_xp": 20,
        "recompensa_pjg": 5,
    }
    datos.update(extra)
    return Curso.objects.create(**datos)


@pytest.fixture
def admin():
    return crear_usuario("admin@jorgegas.cl", roles=("ADMINISTRADOR",))


@pytest.fixture
def trabajador():
    return crear_usuario("jorge@jorgegas.cl", roles=("BODEGUERO",))


@pytest.fixture
def client():
    return APIClient()


@pytest.mark.django_db
class TestPermisos:
    def test_trabajador_no_puede_crear_cursos(self, client, trabajador):
        client.force_authenticate(trabajador)
        respuesta = client.post(f"{PREFIX}/cursos/", {"titulo": "Curso nuevo"}, format="json")
        assert respuesta.status_code == 403

    def test_administrador_puede_crear_cursos(self, client, admin):
        client.force_authenticate(admin)
        respuesta = client.post(
            f"{PREFIX}/cursos/",
            {"titulo": "Curso nuevo", "categoria": "OPERACION", "recompensa_xp": 10, "recompensa_pjg": 2},
            format="json",
        )
        assert respuesta.status_code == 201
        assert Curso.objects.filter(titulo="Curso nuevo").exists()


@pytest.mark.django_db
class TestProgresoYRecompensas:
    def test_completar_leccion_otorga_recompensa_una_sola_vez(self, client, trabajador):
        curso = crear_curso()
        leccion = Leccion.objects.create(curso=curso, titulo="Introducción", contenido="Texto")
        client.force_authenticate(trabajador)

        inscripcion = client.post(f"{PREFIX}/cursos/{curso.pk}/inscribirse/", {}, format="json")
        assert inscripcion.status_code == 201

        primera = client.post(f"{PREFIX}/lecciones/{leccion.pk}/completar/", {}, format="json")
        segunda = client.post(f"{PREFIX}/lecciones/{leccion.pk}/completar/", {}, format="json")
        assert primera.status_code == segunda.status_code == 200
        assert primera.data["estado"] == InscripcionCurso.Estado.COMPLETADO
        assert segunda.data["progreso"] == 100

        perfil = trabajador.worker_profile
        perfil.refresh_from_db()
        assert perfil.xp == 20
        assert perfil.monedas_gas_coin == 5
        assert Certificado.objects.filter(user=trabajador, curso=curso).count() == 1
        eventos = EventoGamificacion.objects.filter(
            user=trabajador, origen_tipo="CAPACITACION", origen_id=curso.pk
        )
        assert eventos.count() == 1

    def test_insignia_de_primer_curso_se_concede_una_vez(self, client, trabajador):
        insignia = Insignia.objects.get(clave="PRIMER_CURSO")
        curso = crear_curso()
        leccion = Leccion.objects.create(curso=curso, titulo="Lección única")
        client.force_authenticate(trabajador)
        client.post(f"{PREFIX}/cursos/{curso.pk}/inscribirse/", {}, format="json")
        client.post(f"{PREFIX}/lecciones/{leccion.pk}/completar/", {}, format="json")

        assert UsuarioInsignia.objects.filter(user=trabajador, insignia=insignia).count() == 1


@pytest.mark.django_db
class TestEvaluacion:
    def test_evaluacion_exige_lecciones_y_aprobacion(self, client, trabajador):
        curso = crear_curso(nota_minima=60)
        leccion = Leccion.objects.create(curso=curso, titulo="Lección")
        pregunta_uno = Pregunta.objects.create(
            curso=curso, enunciado="¿Se debe usar guantes?", opciones=["A) Sí", "B) No"], respuesta_correcta="A"
        )
        pregunta_dos = Pregunta.objects.create(
            curso=curso, enunciado="¿Se revisa el extintor?", opciones=["A) Sí", "B) No"], respuesta_correcta="A"
        )
        client.force_authenticate(trabajador)
        client.post(f"{PREFIX}/cursos/{curso.pk}/inscribirse/", {}, format="json")

        respuesta = client.post(
            f"{PREFIX}/cursos/{curso.pk}/evaluar/",
            {"respuestas": {str(pregunta_uno.pk): "A", str(pregunta_dos.pk): "A"}},
            format="json",
        )
        assert respuesta.status_code == 400

        client.post(f"{PREFIX}/lecciones/{leccion.pk}/completar/", {}, format="json")
        reprobado = client.post(
            f"{PREFIX}/cursos/{curso.pk}/evaluar/",
            {"respuestas": {str(pregunta_uno.pk): "A", str(pregunta_dos.pk): "B"}},
            format="json",
        )
        assert reprobado.status_code == 200
        assert reprobado.data["aprobado"] is False
        assert reprobado.data["nota"] == 50
        trabajador.worker_profile.refresh_from_db()
        assert trabajador.worker_profile.xp == 0

        aprobado = client.post(
            f"{PREFIX}/cursos/{curso.pk}/evaluar/",
            {"respuestas": {str(pregunta_uno.pk): "A", str(pregunta_dos.pk): "A"}},
            format="json",
        )
        assert aprobado.status_code == 200
        assert aprobado.data["aprobado"] is True
        assert aprobado.data["nota"] == 100
        trabajador.worker_profile.refresh_from_db()
        assert trabajador.worker_profile.xp == 20
        assert trabajador.worker_profile.monedas_gas_coin == 5

        repetido = client.post(
            f"{PREFIX}/cursos/{curso.pk}/evaluar/",
            {"respuestas": {str(pregunta_uno.pk): "A", str(pregunta_dos.pk): "A"}},
            format="json",
        )
        assert repetido.status_code == 200
        trabajador.worker_profile.refresh_from_db()
        assert trabajador.worker_profile.xp == 20


@pytest.mark.django_db
class TestConsultas:
    def test_listado_oculta_cursos_inactivos_y_de_nivel_superior(self, client, trabajador, admin):
        visible = crear_curso(titulo="Curso visible")
        crear_curso(titulo="Curso inactivo", activo=False)
        crear_curso(titulo="Curso avanzado", nivel_requerido=5)

        client.force_authenticate(trabajador)
        respuesta = client.get(f"{PREFIX}/cursos/")
        assert respuesta.status_code == 200
        titulos = [curso["titulo"] for curso in respuesta.data]
        assert titulos == [visible.titulo]

        client.force_authenticate(admin)
        respuesta_admin = client.get(f"{PREFIX}/cursos/?todos=1")
        assert respuesta_admin.status_code == 200
        assert len(respuesta_admin.data) == 3

    def test_trabajador_solo_ve_sus_inscripciones(self, client, trabajador, admin):
        curso = crear_curso()
        inscripcion = InscripcionCurso.objects.create(user=trabajador, curso=curso)
        InscripcionCurso.objects.create(user=admin, curso=curso)

        client.force_authenticate(trabajador)
        respuesta = client.get(f"{PREFIX}/inscripciones/")
        assert respuesta.status_code == 200
        assert [item["id"] for item in respuesta.data] == [inscripcion.pk]
