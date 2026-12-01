# --- Etapa 1: build del frontend React/Vite ---
FROM node:20-slim AS frontend

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# --- Etapa 2: backend Django + gunicorn ---
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings.prod

WORKDIR /app

# psycopg2 y Pillow necesitan estas librerías del sistema.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq5 libjpeg62-turbo zlib1g \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Build del frontend generado en la etapa 1 (Whitenoise lo sirve en la raíz).
COPY --from=frontend /app/frontend/dist ./frontend/dist

RUN chmod +x start.sh

EXPOSE 8000

CMD ["./start.sh"]
