from django.urls import path

from auditoria import views

app_name = "auditoria"

urlpatterns = [
    path("logs/", views.AuditoriaLogListView.as_view(), name="logs"),
]
