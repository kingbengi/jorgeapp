import socket

from .base import *  # noqa: F401,F403

DEBUG = True

# Solo en desarrollo: abre el frontend desde cualquier IP de la red local.
# En producción se usa únicamente CORS_ALLOWED_ORIGINS (ver prod.py).
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+):\d+$"
]

# En desarrollo la app se abre desde localhost y desde otros equipos de la
# misma red. Agregamos automáticamente las IP locales de esta máquina para no
# depender de lista fija de direcciones.
_hosts = set(ALLOWED_HOSTS)
try:
    _nombre = socket.gethostname()
    _hosts.add(_nombre)
    _hosts.add(socket.gethostbyname(_nombre))
    for _familia, _tipo, _proto, _canon, _direccion in socket.getaddrinfo(
        _nombre, None, socket.AF_INET
    ):
        _hosts.add(_direccion[0])
except OSError:
    pass
ALLOWED_HOSTS = sorted(host for host in _hosts if host)
