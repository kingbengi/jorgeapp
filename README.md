# JORGEGAS - Sistema de Inventario Diario de Cilindros de Gas

## Módulo de Inventario Diario

Sistema de inventario operativo para la gestión de cilindros de gas, con
cálculo automático del inventario final, auditoría, gamificación y soporte para
correcciones administrativas.

### Fórmula obligatoria

```
INVENTARIO FINAL = INVENTARIO INICIAL + COMPRAS - VENTAS - MERMAS
```

Todas las cantidades se expresan en **unidades de cilindros** (no kilogramos).

### Categorías

- 5 KG
- 11 KG
- 15 KG
- 45 KG

### Control de bodega (Módulo 3)

Cada categoría mantiene saldos independientes para cilindros **LLENO** y
**VACIO**. El saldo total es `LLENO + VACIO` y la continuidad diaria se aplica
por estado: el final de un día es el inicial del siguiente.

Operaciones soportadas: `COMPRA`, `VENTA`, `MERMA`, `ENTRADA`, `SALIDA`,
`DEVOLUCION`, `INTERCAMBIO` y `CANJE`. Una venta con intercambio se registra en
una sola fila atómica: descuenta `cantidad` de **LLENO** y suma `recuperacion`
de **VACIO**. Los canjes con proveedores permiten cantidades distintas en cada
dirección mediante `estado` y `estado_recuperacion`.

Los registros históricos (`COMPRA`, `VENTA`, `MERMA`) se interpretan como
cilindros **LLENO** con `recuperacion=0`; la migración `0002_control_bodega`
conserva sus cantidades originales.

### Endpoints principales (`/api`)

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/inventario/categorias/` | Catálogo de categorías de cilindros. |
| GET | `/api/inventario/inventario/?fecha=YYYY-MM-DD` | Detalle del día: inicial, compras, ventas, mermas, final, saldos por estado y conteo físico. |
| GET | `/api/inventario/saldos/?fecha=YYYY-MM-DD` | Saldos de llenos, vacíos y total por categoría. |
| GET | `/api/inventario/inventarios/?fecha=YYYY-MM-DD` | Historial de jornadas de inventario. |
| POST | `/api/inventario/movimientos/` | Registra cualquier operación de bodega. Cuerpo: `{ "fecha", "tipo", "categoria", "cantidad", "estado", "recuperacion", "estado_recuperacion", "motivo", "observaciones" }`. El motivo es obligatorio para mermas. |
| GET | `/api/inventario/movimientos/` | Historial (filtros: `fecha`, `tipo`, `categoria`, `estado`, `usuario`, `validado`). |
| POST | `/api/inventario/movimientos/<id>/validar/` | Valida un movimiento y dispara recompensas de gamificación. |
| POST | `/api/inventario/movimientos/<id>/editar/` | Corrección de movimiento (solo administrador). Recalcula los inventarios posteriores. |
| POST | `/api/inventario/movimientos/<id>/eliminar/` | Eliminación lógica de un movimiento (solo administrador). |
| POST | `/api/inventario/jornadas/cerrar/` | Cierra la jornada (solo administrador). Cuerpo: `{ "fecha", "observaciones", "conteo_fisico" }`. Las diferencias se registran en auditoría. |

### Autenticación (`/api/auth`)

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/api/auth/token/` | Login con `{ "email", "password" }`. Devuelve `access`, `refresh` y `user` (id, email, nombre y roles). |
| POST | `/api/auth/token/refresh/` | Renueva el access token. Rota el refresh token e invalida el anterior. |
| POST | `/api/auth/logout/` | Invalida el refresh token enviado en `{ "refresh" }`. |
| POST | `/api/auth/password/` | Cambia la contraseña con `{ "password_actual", "password_nueva" }` e invalida las sesiones vigentes. |
| POST | `/api/auth/password-reset/` | Solicita un enlace de recuperación con `{ "email" }`. Responde siempre lo mismo para no revelar qué correos existen. |
| POST | `/api/auth/password-reset/confirm/` | Cambia la contraseña con `{ "uid", "token", "password_nueva" }` usando el enlace recibido. |
| GET | `/api/auth/me/` | Datos del usuario autenticado, incluyendo sus roles. |

El acceso se intenta hasta 20 veces por minuto y dirección IP. El email es
insensible a mayúsculas y el access token dura 15 minutos.

El frontend solicita login cuando no hay sesión vigente, renueva el token
automáticamente ante un `401` y permite cerrar sesión desde la cabecera.

### Recuperación de contraseña

El enlace **“¿Olvidaste tu contraseña?”** solicita un correo con un enlace de un
solo uso, válido por 1 hora, para crear una nueva contraseña. En Render Free los
puertos SMTP (25, 465 y 587) están bloqueados, así que el envío usa una **API
HTTP**. Configura una de estas variables en el panel de Render:

| Variable | Proveedor |
| --- | --- |
| `BREVO_API_KEY` | [Brevo](https://www.brevo.com) (300 correos/día gratis) |
| `RESEND_API_KEY` | [Resend](https://resend.com) |
| `SENDGRID_API_KEY` | [SendGrid](https://sendgrid.com) |

Además define `JORGEGAS_EMAIL_FROM` con un remitente **verificado** en el
proveedor, por ejemplo `JorgeGas <no-reply@jorgegas.cl>`. Sin proveedor
configurado, el correo se imprime en los logs del servidor (útil en desarrollo).
En un plan pagado también puedes usar SMTP con `JORGEGAS_EMAIL_PROVIDER=smtp` y
las variables `DJANGO_EMAIL_HOST`, `DJANGO_EMAIL_PORT`, `DJANGO_EMAIL_HOST_USER`
y `DJANGO_EMAIL_HOST_PASSWORD`.

> Al actualizar desde una versión anterior, ejecutar `python manage.py migrate`
> para crear las tablas de tokens invalidados (`token_blacklist`).

### Jerarquía laboral y usuario Gustavo

Los **cargos** (`BODEGUERO`, `SUBENCARGADO_BODEGA`, `ENCARGADO_BODEGA` y
`MECANICO`, del taller) son independientes de los **roles técnicos**
(`BODEGUERO`, `ADMINISTRADOR` y el legado `ADMIN`). Un ascenso cambia el cargo y
se registra en el historial; **no** asigna permisos automáticamente.
`ADMINISTRADOR` sigue siendo el rol de acceso superior.

Gustavo se crea con username `gustavo.bodega`, email
`gustavo.bodega@jorgegas.cl`, nombre `Gustavo`, área `Bodega`, cargo
`SUBENCARGADO_BODEGA` y rol base `BODEGUERO`. La creación es idempotente: el
comando comprueba primero si existe por username o email y, si existe, no
reemplaza su contraseña.

El subencargado puede registrar/consultar operaciones, revisar y validar
movimientos **de otros** trabajadores y solicitar ajustes. No puede editar o
eliminar históricos, cerrar jornadas, administrar usuarios/roles, modificar
configuraciones ni aprobar sus propios movimientos. La cuenta recién creada
tiene `debe_cambiar_password=True`: solo puede consultar `/api/auth/me/` y
cambiar su contraseña hasta completar el cambio.

El módulo **Mi perfil** del frontend muestra, con datos reales del backend, la
identidad de la cuenta, el cargo jerárquico con etiqueta legible, los roles
técnicos, el progreso de rango (XP/PJG), las insignias, los indicadores de
elegibilidad frente a sus umbrales, el historial de cargos y las certificaciones.
Los indicadores son informativos: no otorgan permisos ni ascensos automáticos.
La foto de perfil se puede cambiar con dos botones: **Tomar foto** (abre la
cámara en el celular) y **Elegir de galería** (selecciona una imagen existente).
En escritorio ambos abren el selector de archivos.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/users/elegibilidad/?usuario=<id>` | XP, PJG, capacitaciones, desempeño y umbrales (informativo). |
| GET | `/api/users/cargos/` | Historial de cargos (propios; el administrador ve todos). |
| POST | `/api/users/cargos/promover/` | Registra un cambio de cargo (solo administrador). |
| POST | `/api/users/roles/` | Asigna o revoca un rol técnico con auditoría (solo administrador). |
| POST | `/api/inventario/movimientos/<id>/solicitar-ajuste/` | Solicita una corrección sin tocar el histórico. |
| GET | `/api/inventario/ajustes/` | Solicitudes propias (el administrador ve todas). |
| POST | `/api/inventario/ajustes/<id>/resolver/` | Resuelve una solicitud (solo administrador). |

### Personal y asistencia (solo Gustavo)

El perfil de Gustavo (**Mi personaje**) tiene una pestaña **Personal** visible
únicamente para su cuenta. Desde ella elige trabajadores **ya creados** en el
sistema, los agrega a su personal y les toma la asistencia por día con estado
`PRESENTE`, `AUSENTE`, `TARDANZA` o `LICENCIA` y observación opcional. Dar de baja
a un trabajador no borra su historial. Cada alta, baja y marcaje queda en
auditoría; el trabajador conserva su recompensa de gamificación porque el
registro de asistencia sigue siendo uno solo por usuario y fecha.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/users/asistencia/usuarios/` | Usuarios activos disponibles para elegir (excluye a Gustavo). |
| GET | `/api/users/asistencia/personal/?fecha=YYYY-MM-DD` | Personal activo con la asistencia de esa fecha. |
| POST | `/api/users/asistencia/personal/` | Agrega un usuario existente al personal. Cuerpo: `{ "usuario": <id> }`. |
| DELETE | `/api/users/asistencia/personal/<id>/` | Da de baja a un trabajador del personal. |
| GET | `/api/users/asistencia/personal/dia/?fecha=YYYY-MM-DD` | Asistencia del día y resumen por estado. |
| POST | `/api/users/asistencia/personal/dia/` | Marca o actualiza la asistencia. Cuerpo: `{ "usuario", "fecha", "estado", "observaciones" }`. |
| GET | `/api/users/asistencia/personal/historial/?desde=&hasta=&usuario=&estado=` | Historial de asistencia del personal. |

Estos endpoints responden `403` para cualquier cuenta que no sea Gustavo y
también mientras su cambio de contraseña temporal esté pendiente. `/auth/me/`
expone `es_gustavo` para que el frontend muestre la pestaña sólo a él.

### Procedimiento seguro para la contraseña inicial de Gustavo

```bash
python manage.py migrate
python manage.py crear_usuario_gustavo
```

El comando pide la contraseña temporal dos veces con `getpass` (sin eco) y
valida las reglas de Django. Para automatización con un gestor de secretos:

```bash
export JORGEGAS_GUSTAVO_PASSWORD="$(openssl rand -base64 24)"
python manage.py crear_usuario_gustavo --password-desde-entorno
unset JORGEGAS_GUSTAVO_PASSWORD
```

La contraseña nunca se imprime, se escribe en el repositorio ni se registra en
auditoría: entreguela por un canal seguro. En el primer inicio de sesión el
frontend exige el cambio; el backend bloquea el resto de endpoints mientras
`debe_cambiar_password` esté activo. Si vuelve a ejecutar el comando, el usuario
existente se conserva intacto.

### Cuenta de Víctor (mecánico del taller)

Víctor se crea con username `victor.mecanico`, email
`victor@jorgegas.cl`, nombre `Víctor`, área `Taller`, cargo `MECANICO` y rol
base `BODEGUERO`. El cargo es operativo del taller: no otorga jerarquía ni
permisos adicionales. La creación es idempotente: si la cuenta ya existe se
conserva su contraseña y se verifica el cargo y el rol. La cuenta recién creada
tiene `debe_cambiar_password=True` y solo puede consultar `/api/auth/me/` y
cambiar su contraseña hasta completar el cambio.

```bash
python manage.py migrate
python manage.py crear_usuario_victor
```

El comando pide la contraseña temporal dos veces con `getpass` (sin eco) y
valida las reglas de Django. Para automatización con un gestor de secretos:

```bash
export JORGEGAS_VICTOR_PASSWORD="$(openssl rand -base64 24)"
python manage.py crear_usuario_victor --password-desde-entorno
unset JORGEGAS_VICTOR_PASSWORD
```

La contraseña nunca se imprime, se escribe en el repositorio ni se registra en
auditoría: entréguela por un canal seguro. Si vuelve a ejecutar el comando, el
usuario existente se conserva intacto salvo el cambio explícito con
`--reset-password`.

### Flujo de gamificación

- Cada movimiento validado otorga **XP** y **PJG** una sola vez.
- Las recompensas, insignias y el avance de misiones se atribuyen a quien
  registró la operación, no a quien la valida (si el movimiento histórico no
  tiene responsable, se usa quien valida).
- El inventario inicial otorga XP/PJG mediante la misión `00-inventario-inicial`.
  Si la recompensa quedó pendiente (por ejemplo, en registros anteriores), se
  recupera automáticamente al consultar el perfil o las misiones, sin duplicarla.
- La validación, edición y recálculo no duplican eventos ni recompensas.
- Las insignias y misiones se evalúan automáticamente.
- Las recompensas se configuran desde el panel de Django (`/admin/`).

#### Misiones diarias operativas

La migración `gamificacion/0005` crea tres misiones diarias vinculadas a datos
reales del sistema:

| Misión | Métrica | Cómo se completa |
| --- | --- | --- |
| `01-contar-bodega` | `CONTEO_BODEGA` | Registrando el conteo físico por categoría desde la pestaña **Conteo**. |
| `02-reporte-asistencia-diario` | `ASISTENCIA` | Enviando el reporte del día desde **Mi perfil → Asistencia diaria**. |
| `03-recarga-descarga-camiones` | `CAMIONES` | En **Conteo → + Agregar salida** (recarga) y en **Bodega → Más operaciones → Descarga de camión** (descarga). Requiere una operación de cada sentido. |

Las tres usan eventos de gamificación idempotentes por usuario, día y origen;
no otorgan permisos ni cambian el cargo laboral.

#### Misiones únicas de fotos

La migración `gamificacion/0006` crea dos misiones de frecuencia **Única** que
entregan XP y PJG una sola vez en toda la vida del usuario:

| Misión | Métrica | Cómo se completa |
| --- | --- | --- |
| `04-foto-perfil` | `FOTO_PERFIL` | Subiendo la foto desde **Mi personaje → Agregar foto**. |
| `05-foto-camion` | `FOTO_CAMION` | Adjuntando una foto al crear o editar un camión en **Flota**, o desde el botón **Foto / Subir foto** (también disponible para Gustavo). |

El periodo de estas misiones es fijo (`2000-01-01`), por lo que no se repiten
cada día al subir otra foto o al consultar el perfil.

Las misiones pueden estar **asignadas a un trabajador** (`Misión.usuario`): las
misiones globales las ven todos y las asignadas solo el usuario indicado. La
migración `gamificacion/0007` reserva `05-foto-camion` para Gustavo, y el
comando `crear_usuario_gustavo` la asigna si la cuenta se crea después. Gustavo
puede subir/quitar fotos de camiones mediante
`POST /api/flota/camiones/<id>/foto/` y `.../foto/eliminar/`; el CRUD general de
flota sigue siendo exclusivo de administradores.

El reporte de asistencia expone `GET/POST /api/users/asistencia/`. Cada usuario
ve solo su propio reporte; un administrador puede filtrar por `?usuario=<id>`.

### Módulo de Capacitaciones (`/api/capacitaciones`)

- Los administradores crean cursos, lecciones y evaluaciones opcionales.
- Los trabajadores se inscriben, completan lecciones y rinden evaluaciones.
- El backend verifica el progreso, emite certificado y otorga XP/PJG una sola vez por `(usuario, curso)`.
- Endpoints principales: `GET/POST /cursos/`, `GET /cursos/<id>/`,
  `POST /cursos/<id>/inscribirse/`, `POST /cursos/<id>/evaluar/`,
  `POST /lecciones/<id>/completar/`, `GET /inscripciones/`, `GET /certificados/`
  y `GET /resumen/`.
- El frontend expone el módulo en la pestaña **Capacitaciones** del dashboard.

### Frontend de bodega

La pestaña **Bodega** muestra existencias de llenos, vacíos y totales por
categoría, indicadores, historial con responsable y botones para compras,
ventas, mermas, devoluciones, intercambios, canjes y cierre de jornada. El
cierre permite declarar el conteo físico y visualizar diferencias antes de
confirmar.

### Módulo de Flota (`/api/flota`)

La pestaña **Camiones** permite consultar la flota, buscar por patente y
filtrar por estado, en vista de tabla (con miniatura) o de galería. Los
administradores pueden agregar, editar y eliminar unidades; cada cambio queda
registrado en auditoría. El estado `PANA` exige un motivo, y al volver a
`OPERATIVO` el motivo se limpia automáticamente.

Cada camión puede tener una **foto** (JPG, PNG o WebP, máximo 5 MB). Los
administradores la adjuntan en el formulario de alta/edición como
`multipart/form-data` en el campo `foto`. **Gustavo** tiene acceso exclusivo a
las fotos: desde el botón **Foto / Subir foto** de cada camión puede cargarla,
reemplazarla o quitarla, sin poder modificar el resto de los datos. Ambos
endpoints de imagen también otorgan la misión `05-foto-camion`.
Las imágenes se guardan en `MEDIA_ROOT/flota/camiones/` y el listado devuelve
`foto_url` absoluta. Con `DEBUG=True`, Django sirve `/media/` automáticamente;
en producción debe hacerlo el servidor web o un almacenamiento externo.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/flota/camiones/` | Listado de camiones (filtros: `estado`, `activo`, `buscar`). |
| POST | `/api/flota/camiones/` | Alta de camión (solo administrador). |
| GET | `/api/flota/camiones/<id>/` | Detalle de un camión. |
| PATCH/PUT | `/api/flota/camiones/<id>/` | Edición de un camión (solo administrador). |
| DELETE | `/api/flota/camiones/<id>/` | Eliminación de un camión (solo administrador). |
| POST | `/api/flota/camiones/<id>/foto/` | Carga o reemplaza la foto (administrador o Gustavo; sólo campo `foto`). |
| POST | `/api/flota/camiones/<id>/foto/eliminar/` | Quita la foto del camión (administrador o Gustavo). |

La migración `0002_camiones_iniciales` carga la flota entregada por la
operación de forma idempotente: 15 camiones operativos y 4 con pana
(`PBKB32`, `KPXS30`, `PJPP54`, `PBKB89`).


### Arquitectura

- `inventario`: dominio principal (categorías, inventario diario, movimientos).
- `flota`: camiones, estados operativos y motivos de pana.
- `capacitaciones`: cursos, progreso, certificados y recompensas verificadas.
- `auditoria`: logs de acciones críticas (ediciones, eliminaciones, cierres).
- `gamificacion`: XP, PJG, misiones e insignias.
- `estadisticas`: reportes y resúmenes estadísticos.
- `users`: autenticación (JWT) y perfiles de trabajadores.

## Ejecución

```bash
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

El frontend consume la API en el mismo host desde el que se abre: en local
`http://localhost:8000/api` y, si se accede desde otro equipo de la red,
`http://<IP-del-servidor>:8000/api`. Por eso `npm run dev` escucha en todas las
interfaces. No definir `VITE_API_URL` apuntando a un servidor de prueba con base
de datos aislada: las credenciales reales sólo existen en la base PostgreSQL
del backend principal. Los orígenes autorizados se configuran con
`DJANGO_CORS_ALLOWED_ORIGINS` (por defecto los puertos 5173 y 5175 de Vite) y
las IP permitidas con `DJANGO_ALLOWED_HOSTS`.

Para que varios usuarios puedan entrar al mismo tiempo:

```bash
# En el servidor (ya escucha en 0.0.0.0:8000 y en 0.0.0.0:5173)
python manage.py runserver 0.0.0.0:8000
cd frontend && npm run dev
# Cada persona abre http://<IP-del-servidor>:5173 con su propia cuenta
```

Cada sesión se guarda en el `localStorage` de su propio navegador, por lo que
no se comparten tokens entre usuarios. Si la IP del servidor cambia,
actualízala en `DJANGO_ALLOWED_HOSTS` y reinicia Django.

### Alta de cuentas y despliegue

Los administradores pueden crear cuentas desde **Administrar → Roles y
permisos** (correo, nombre, contraseña y rol). La API también acepta
`POST /api/users/` con `{ email, nombre, password, rol }`. Para restablecer la
contraseña de Gustavo:

```bash
python manage.py crear_usuario_gustavo --reset-password
```

`GET /health` devuelve `{"status": "ok"}` para sondeos de disponibilidad.
Para levantar todo con contenedores:

```bash
docker compose up --build
```

En producción usa `config.settings.prod` y define `DJANGO_SECRET_KEY` (mínimo
50 caracteres aleatorios); `manage.py check --deploy` pasa sin advertencias.

### Publicar en Render (o Railway)

El despliegue usa **un solo servicio**: Django sirve la API y el build de React
(Whitenoise), así que frontend y backend comparten dominio y no hay que
configurar CORS ni `VITE_API_URL`.

1. **Sube el código a GitHub** (el `.env` queda fuera por `.gitignore`):

   ```bash
   git init && git add . && git commit -m "JorgeGas listo para producción"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/jorgegas.git
   git push -u origin main
   ```

2. **Crea el servicio en Render**: *New → Blueprint*, elige el repositorio y
   Render lee `render.yaml` (servicio Docker + PostgreSQL). Si prefieres
   hacerlo a mano: *New → Web Service* (runtime Docker) y *New → PostgreSQL*,
   y define las variables de entorno `DJANGO_SETTINGS_MODULE=config.settings.prod`,
   `DJANGO_SECRET_KEY` y `DATABASE_URL` (la entrega la base de datos).

3. **Genera la clave secreta** (el servicio no arranca si tiene menos de 50
   caracteres):

   ```bash
   python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"
   ```

4. Al terminar el deploy, en la pestaña *Shell* del servicio crea el
   administrador:

   ```bash
   python manage.py createsuperuser
   ```

5. Abre `https://TU-APP.onrender.com` y entra con esa cuenta.

`start.sh` aplica las migraciones y `collectstatic` en cada arranque. En
Railway el proceso es equivalente: servicio Docker + plugin PostgreSQL, que
expone `DATABASE_URL`; el dominio público se detecta automáticamente.

Consideraciones del plan gratuito: el servicio se suspende por inactividad
(primer acceso lento), el PostgreSQL gratuito de Render caduca a los 30 días
(puedes usar Neon y pegar su `DATABASE_URL`) y el disco es efímero, por lo que
las fotos subidas (`media/`) se pierden al redesplegar. Para conservarlas,
descomenta el `disk` de `render.yaml` (plan de pago) o usa almacenamiento
externo con `DJANGO_SERVE_MEDIA=False`.

## Experiencia JORGEGAS (rediseño)

El frontend (`frontend/src`) implementa un Design System centralizado
(`styles/tokens.css`, `styles/game.css`, `styles/legacy.css`) con tema oscuro por
defecto, tema claro, componentes reutilizables (`components/game`) y paneles que
consumen únicamente los endpoints existentes. La barra lateral muestra arriba un
perfil de juego (avatar del usuario, nivel, rango y progreso XP) que abre
**Mi personaje** al pulsarlo; la marca JORGEGAS queda en el pie de la barra.
Los rangos visibles se derivan de
`NivelConfig` (con propuesta por defecto cuando el catálogo está vacío) y no
modifican XP, PJG, cargos ni permisos.

Módulos pendientes (sin backend disponible, no se muestran datos simulados):
taller mecánico, seguridad, clientes, proveedores, torneos/clasificación
abierta, tienda PJG, transacciones canjeables, notificaciones push, misiones
mensuales/especiales/de equipo/de capacitación/de seguridad y reportes avanzados.

## Tests

```bash
python manage.py check
python manage.py makemigrations --check --dry-run
pytest
cd frontend && npm run build
```
