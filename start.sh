#!/bin/sh
# Arranque de producción: aplica migraciones, recolecta estáticos y levanta
# gunicorn. Pensado para Render/Railway y para docker compose.
set -e

echo "Aplicando migraciones..."
python manage.py migrate --noinput

echo "Recolectando archivos estáticos..."
python manage.py collectstatic --noinput

# Bootstrap de superusuario de producción sin shell (Render Free):
# solo se ejecuta si JORGEGAS_CREATE_SUPERUSER_ENABLED=true.
# El comando es idempotente, no revela secretos y no modifica usuarios existentes.
if [ "${JORGEGAS_CREATE_SUPERUSER_ENABLED:-false}" = "true" ]; then
  echo "Ejecutando creación idempotente de superusuario..."
  python manage.py crear_superusuario
fi

echo "Iniciando gunicorn en el puerto ${PORT:-8000}..."
exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-3}" \
  --timeout 60 \
  --access-logfile - \
  --error-logfile -
