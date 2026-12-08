import os
from datetime import timedelta
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parents[2]

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "django-insecure-cambiar-esta-clave-en-produccion-7f3a9c2b1d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0d2e4f6a8",
)

DEBUG = os.environ.get("DJANGO_DEBUG", "True").lower() in ("true", "1", "yes")

ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,0.0.0.0,192.168.1.2,192.168.1.32").split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "users",
    "gamificacion",
    "inventario",
    "flota",
    "auditoria",
    "estadisticas",
    "capacitaciones",
    "pedidos",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # Sirve los archivos estáticos (admin y build del frontend) sin depender
    # de nginx en producción.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# El frontend de Vite se sirve desde otro origen (p. ej. http://localhost:5173).
# Sin estos orígenes permitidos el navegador bloquea el fetch y muestra
# "Failed to fetch" en el formulario de inicio de sesión.
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "DJANGO_CORS_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5175,http://127.0.0.1:5175",
    ).split(",")
    if origin.strip()
]

ROOT_URLCONF = "config.urls"

# --------------------------------------------------------------------------
# Recuperación de contraseña
# --------------------------------------------------------------------------
# URL pública del frontend que se incluye en el enlace del correo. En Render
# se deduce del host público; en desarrollo apunta al servidor de Vite.
APP_BASE_URL = os.environ.get("JORGEGAS_APP_BASE_URL", "").rstrip("/")
if not APP_BASE_URL:
    _host_publico = os.environ.get("RENDER_EXTERNAL_HOSTNAME") or os.environ.get(
        "RAILWAY_PUBLIC_DOMAIN"
    )
    if _host_publico:
        APP_BASE_URL = f"https://{_host_publico}"
    elif DEBUG:
        APP_BASE_URL = "http://localhost:5173"

# Validez del enlace de restablecimiento (en segundos). Por defecto, 1 hora.
PASSWORD_RESET_TIMEOUT = int(
    os.environ.get("JORGEGAS_PASSWORD_RESET_TIMEOUT", "3600")
)

# En Render Free los puertos SMTP están bloqueados. Se admiten proveedores
# con API HTTP (Brevo, Resend o SendGrid). Si no hay ninguno configurado, el
# proveedor "console" imprime el correo en los logs (útil en desarrollo).
EMAIL_PROVIDER = os.environ.get("JORGEGAS_EMAIL_PROVIDER", "").strip().lower()
if not EMAIL_PROVIDER:
    for _variable, _proveedor in (
        ("BREVO_API_KEY", "brevo"),
        ("RESEND_API_KEY", "resend"),
        ("SENDGRID_API_KEY", "sendgrid"),
    ):
        if os.environ.get(_variable):
            EMAIL_PROVIDER = _proveedor
            break
    else:
        EMAIL_PROVIDER = "smtp" if os.environ.get("DJANGO_EMAIL_HOST") else "console"

DEFAULT_FROM_EMAIL = os.environ.get(
    "JORGEGAS_EMAIL_FROM", "JorgeGas <no-reply@jorgegas.cl>"
)
# Secreto compartido con Chatfuel: se exige como
# ``Authorization: Bearer <CHATFUEL_API_KEY>`` en POST /api/pedidos/.
# Sin esta variable el endpoint rechaza todas las solicitudes (503).
CHATFUEL_API_KEY = os.environ.get("CHATFUEL_API_KEY", "")
BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "")
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
SENDGRID_API_KEY = os.environ.get("SENDGRID_API_KEY", "")

# SMTP de respaldo (servicios pagados o desarrollo local).
EMAIL_BACKEND = os.environ.get(
    "DJANGO_EMAIL_BACKEND",
    (
        "django.core.mail.backends.console.EmailBackend"
        if EMAIL_PROVIDER == "console"
        else "django.core.mail.backends.smtp.EmailBackend"
    ),
)
EMAIL_HOST = os.environ.get("DJANGO_EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("DJANGO_EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("DJANGO_EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("DJANGO_EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("DJANGO_EMAIL_USE_TLS", "true").lower() in (
    "true",
    "1",
    "yes",
)
EMAIL_USE_SSL = os.environ.get("DJANGO_EMAIL_USE_SSL", "false").lower() in (
    "true",
    "1",
    "yes",
)
EMAIL_TIMEOUT = 15

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [
            BASE_DIR / "templates",
        ],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "users.permissions.PuedeAcceder",
    ),
    "DEFAULT_PAGINATION_CLASS": "config.pagination.PaginacionOpcional",
    "PAGE_SIZE": 100,
    # Varios operadores pueden compartir la misma IP (NAT de la bodega):
    # 20/minuto bloqueaba intentos legítimos al cambiar de usuario.
    "DEFAULT_THROTTLE_RATES": {
        "login": "100/minute",
        "refresh": "60/minute",
        "logout": "60/minute",
        "password": "20/minute",
        "password_reset": "20/hour",
        "password_reset_confirm": "60/hour",
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
}

AUTH_USER_MODEL = "users.User"
AUTHENTICATION_BACKENDS = ["users.authentication.EmailBackend"]

# Umbrales informativos de elegibilidad para ascensos; NO otorgan permisos.
JORGEGAS_UMBRALES_PROMOCION = {
    "xp": 50,
    "pjg": 10,
    "capacitaciones_completadas": 1,
    "desempeño": 70,
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "es"
TIME_ZONE = "America/Santiago"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# El build de React (frontend/dist) se sirve desde la raíz del mismo dominio,
# de modo que frontend y API comparten origen (sin CORS ni puertos extra).
WHITENOISE_ROOT = BASE_DIR / "frontend" / "dist"
WHITENOISE_INDEX_FILE = True

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# Sin nginx (Render/Railway), Django sirve las fotos subidas. Desactívalo si
# usas S3/almacenamiento externo con DJANGO_SERVE_MEDIA=False.
SERVE_MEDIA_FILES = os.environ.get("DJANGO_SERVE_MEDIA", "True").lower() in (
    "true",
    "1",
    "yes",
)

# Permite subir fotos de perfil de hasta 5 MB sin que Django corte la petición
# antes de que el serializer pueda validarla.
DATA_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# En plataformas como Render o Railway la base llega como DATABASE_URL.
# En local o Docker se usan las variables POSTGRES_* de siempre.
DATABASE_URL = os.environ.get("DATABASE_URL")
if DATABASE_URL:
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL, conn_max_age=600, conn_health_checks=True
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("POSTGRES_DB", "jorgegas"),
            "USER": os.environ.get("POSTGRES_USER", "jorgegas"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "jorgegas"),
            "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        }
    }
