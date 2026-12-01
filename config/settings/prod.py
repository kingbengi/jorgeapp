import os

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403

DEBUG = False

# En producción la clave debe venir del entorno; nunca del valor por defecto
# de desarrollo definido en base.py.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY or len(SECRET_KEY) < 50:
    raise ImproperlyConfigured(
        "Define DJANGO_SECRET_KEY con una clave aleatoria de al menos 50 caracteres."
    )

# El dominio público lo entrega la plataforma (Render/Railway). Se agrega
# automáticamente para no depender de configurarlo a mano.
for _variable in ("RENDER_EXTERNAL_HOSTNAME", "RAILWAY_PUBLIC_DOMAIN"):
    _host = os.environ.get(_variable)
    if _host and _host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(_host)

if not any(h not in ("localhost", "127.0.0.1", "0.0.0.0") for h in ALLOWED_HOSTS):
    raise ImproperlyConfigured(
        "Define DJANGO_ALLOWED_HOSTS con el dominio público del servicio."
    )

CSRF_TRUSTED_ORIGINS = [
    origen.strip()
    for origen in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",")
    if origen.strip()
]
for _variable in ("RENDER_EXTERNAL_HOSTNAME", "RAILWAY_PUBLIC_DOMAIN"):
    _host = os.environ.get(_variable)
    if _host:
        _origen = f"https://{_host}"
        if _origen not in CSRF_TRUSTED_ORIGINS:
            CSRF_TRUSTED_ORIGINS.append(_origen)

# Los archivos estáticos del admin se sirven comprimidos y con hash.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_SSL_REDIRECT = True
# Los sondeos de salud de la plataforma pueden llegar por HTTP interno.
SECURE_REDIRECT_EXEMPT = [r"^health/?$"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
