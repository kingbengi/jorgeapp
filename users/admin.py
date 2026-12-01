from django.contrib import admin

from auditoria.services import registrar_auditoria
from users.choices import Cargo
from users.models import (
    AsistenciaDiaria,
    HistorialCargo,
    PersonalAsistencia,
    Rol,
    User,
    UserRol,
    WorkerProfile,
)


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = (
        "email",
        "username",
        "nombre",
        "is_active",
        "is_staff",
        "is_superuser",
        "debe_cambiar_password",
        "date_joined",
    )
    search_fields = ("email", "username", "nombre")
    list_filter = ("is_active", "is_staff", "is_superuser", "debe_cambiar_password")
    readonly_fields = ("date_joined",)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        campos = {"is_staff", "is_superuser", "is_active"} & set(form.changed_data)
        if campos:
            registrar_auditoria(
                usuario=request.user,
                accion="CAMBIO_PERMISO",
                entidad="USUARIO",
                entidad_id=obj.pk,
                detalle={
                    "campos": sorted(campos),
                    "valores": {campo: getattr(obj, campo) for campo in sorted(campos)},
                    "origen": "admin",
                },
            )


@admin.register(Rol)
class RolAdmin(admin.ModelAdmin):
    list_display = ("nombre",)
    search_fields = ("nombre",)


@admin.register(UserRol)
class UserRolAdmin(admin.ModelAdmin):
    list_display = ("user", "rol")
    list_filter = ("rol",)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if not change:
            registrar_auditoria(
                usuario=request.user,
                accion="CAMBIO_PERMISO",
                entidad="USUARIO",
                entidad_id=obj.user_id,
                detalle={
                    "rol": obj.rol.nombre,
                    "operacion": "ASIGNAR",
                    "origen": "admin",
                },
            )

    def delete_model(self, request, obj):
        usuario_id, nombre_rol = obj.user_id, obj.rol.nombre
        super().delete_model(request, obj)
        registrar_auditoria(
            usuario=request.user,
            accion="CAMBIO_PERMISO",
            entidad="USUARIO",
            entidad_id=usuario_id,
            detalle={
                "rol": nombre_rol,
                "operacion": "REVOCAR",
                "origen": "admin",
            },
        )


@admin.register(WorkerProfile)
class WorkerProfileAdmin(admin.ModelAdmin):
    list_display = (
        "nombre",
        "cargo",
        "cargo_codigo",
        "departamento",
        "nivel",
        "xp",
        "monedas_gas_coin",
    )
    list_filter = ("departamento", "cargo_codigo")
    search_fields = ("nombre", "cargo")

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if {"cargo", "cargo_codigo"} & set(form.changed_data):
            registrar_auditoria(
                usuario=request.user,
                accion="CAMBIO_CARGO",
                entidad="USUARIO",
                entidad_id=obj.user_id,
                detalle={
                    "cargo_anterior": form.initial.get("cargo_codigo")
                    or form.initial.get("cargo"),
                    "cargo_nuevo": obj.cargo_codigo or Cargo.normalizar(obj.cargo),
                    "origen": "admin",
                },
            )


@admin.register(HistorialCargo)
class HistorialCargoAdmin(admin.ModelAdmin):
    list_display = ("fecha", "usuario", "cargo_anterior", "cargo_nuevo", "administrador")
    list_filter = ("cargo_nuevo",)
    search_fields = ("usuario__email", "motivo")
    readonly_fields = ("fecha",)


@admin.register(PersonalAsistencia)
class PersonalAsistenciaAdmin(admin.ModelAdmin):
    list_display = ("usuario", "activo", "agregado_por", "creado_en")
    list_filter = ("activo",)
    search_fields = ("usuario__email", "usuario__nombre")
    readonly_fields = ("creado_en",)


@admin.register(AsistenciaDiaria)
class AsistenciaDiariaAdmin(admin.ModelAdmin):
    list_display = ("fecha", "user", "estado", "registrado_por", "registrado_en")
    list_filter = ("estado", "fecha")
    search_fields = ("user__email", "user__nombre", "observaciones")
    readonly_fields = ("registrado_en", "actualizado_en")
    raw_id_fields = ("registrado_por",)
