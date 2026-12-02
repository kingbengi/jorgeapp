from .base import *  # noqa: F401, F403

DEBUG = False

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

# Evita que los tests compartan el límite de intentos de login por IP.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {
        "login": "1000/minute",
        "refresh": "1000/minute",
        "logout": "1000/minute",
        "password": "1000/minute",
        "password_reset": "1000/minute",
        "password_reset_confirm": "1000/minute",
    },
}
