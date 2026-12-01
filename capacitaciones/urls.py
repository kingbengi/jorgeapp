from django.urls import path

from capacitaciones import views

app_name = "capacitaciones"

urlpatterns = [
    path("cursos/", views.CursoListCreateView.as_view(), name="cursos"),
    path("cursos/<int:pk>/", views.CursoDetailView.as_view(), name="curso-detalle"),
    path("cursos/<int:curso_id>/inscribirse/", views.InscribirseView.as_view(), name="inscribirse"),
    path("cursos/<int:curso_id>/evaluar/", views.EvaluarCursoView.as_view(), name="evaluar"),
    path("lecciones/", views.LeccionListCreateView.as_view(), name="lecciones"),
    path("lecciones/<int:pk>/", views.LeccionDetailView.as_view(), name="leccion-detalle"),
    path("lecciones/<int:leccion_id>/completar/", views.CompletarLeccionView.as_view(), name="completar-leccion"),
    path("preguntas/", views.PreguntaListCreateView.as_view(), name="preguntas"),
    path("preguntas/<int:pk>/", views.PreguntaDetailView.as_view(), name="pregunta-detalle"),
    path("inscripciones/", views.MisInscripcionesView.as_view(), name="mis-inscripciones"),
    path("inscripciones/<int:pk>/", views.InscripcionDetailView.as_view(), name="inscripcion-detalle"),
    path("admin/inscripciones/", views.AdminInscripcionesView.as_view(), name="admin-inscripciones"),
    path("certificados/", views.MisCertificadosView.as_view(), name="certificados"),
    path("resumen/", views.ResumenCapacitacionesView.as_view(), name="resumen"),
]
