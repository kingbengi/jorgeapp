const ACCESS_KEY = "jorgegas_access_token";
const REFRESH_KEY = "jorgegas_refresh_token";
const USER_KEY = "jorgegas_user";

// La API se resuelve a partir del host con el que se abrió el frontend.
// Así funciona tanto en local (localhost:5173 -> localhost:8000) como cuando
// varios usuarios acceden desde otros equipos de la red
// (192.168.x.x:5173 -> 192.168.x.x:8000), sin depender del localhost de cada
// dispositivo. VITE_API_URL sigue teniendo prioridad si se define explícitamente.
function resolverApiBase() {
  const configurada = import.meta.env.VITE_API_URL;
  if (configurada) return configurada.replace(/\/$/, "") + "/api";
  if (typeof window === "undefined") return "http://localhost:8000/api";

  const { protocol, hostname, port } = window.location;
  // En desarrollo (Vite en 5173/5175) la API vive en el puerto 8000 del mismo
  // equipo. En producción (Django sirve el frontend) se usa el mismo origen.
  if (port === "5173" || port === "5175") {
    return `${protocol}//${hostname}:8000/api`;
  }
  if (port === "8000") return `${protocol}//${hostname}/api`;
  return `${window.location.origin}/api`;
}

const API_BASE = resolverApiBase();
export const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");

export const AUTH_CHANGED_EVENT = "jorgegas:auth-changed";

export function getToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

export function setSesion({ access, refresh, user } = {}) {
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  notificarCambioAuth();
}

export function clearSesion() {
  [ACCESS_KEY, REFRESH_KEY, USER_KEY].forEach((clave) => localStorage.removeItem(clave));
  notificarCambioAuth();
}

function notificarCambioAuth() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }
}

// Varias peticiones pueden recibir un 401 al mismo tiempo. Como el refresh
// rota (y blacklistea) el token, renovarlo una vez por cada petición hace que
// todas menos una fallen. Compartimos una única renovación en curso.
let renovacionEnCurso = null;

function renovarToken() {
  if (!renovacionEnCurso) {
    renovacionEnCurso = (async () => {
      const refresh = getRefreshToken();
      if (!refresh) return false;
      const respuesta = await fetch(`${API_BASE}/auth/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!respuesta.ok) return false;
      const datos = await respuesta.json();
      setSesion({ access: datos.access, refresh: datos.refresh, user: getUser() });
      return true;
    })();
    renovacionEnCurso.finally(() => {
      renovacionEnCurso = null;
    });
  }
  return renovacionEnCurso;
}

export function registrarError(mensaje, error) {
  if (typeof console !== "undefined" && console.warn) {
    console.warn(`[JorgeGas] ${mensaje}`, error?.message || error || "");
  }
}

async function api(path, { method = "GET", body, auth = true, reintentar = true } = {}) {
  const esFormData = typeof FormData !== "undefined" && body instanceof FormData;
  let response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(esFormData ? {} : { "Content-Type": "application/json" }),
      ...(auth && getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: body ? (esFormData ? body : JSON.stringify(body)) : undefined,
  });

  if (response.status === 401 && auth && reintentar && getRefreshToken()) {
    if (await renovarToken()) {
      return api(path, { method, body, auth, reintentar: false });
    }
    registrarError("No se pudo renovar la sesión", response);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && auth) clearSesion();
    const extraerMensaje = (valor) => {
      if (!valor) return "";
      if (typeof valor === "string") return valor;
      if (Array.isArray(valor)) return valor.map(extraerMensaje).filter(Boolean).join(" ");
      if (typeof valor === "object") {
        return Object.values(valor).map(extraerMensaje).filter(Boolean).join(" ");
      }
      return String(valor);
    };
    const mensaje =
      data.detalle ||
      data.detail ||
      extraerMensaje(data) ||
      `No se pudo completar la operación (${response.status}).`;
    const error = new Error(mensaje);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export async function login(email, password) {
  const data = await api("/auth/token/", { method: "POST", body: { email, password }, auth: false });
  setSesion(data);
  // /auth/me/ es el único endpoint además del cambio de clave accesible con
  // contraseña temporal; desde ahí obtenemos el indicador de cambio obligatorio.
  try {
    const actual = await api("/auth/me/");
    setSesion({ access: data.access, refresh: data.refresh, user: actual });
  } catch (error) {
    // Si falla la consulta, se conserva la sesión ya iniciada.
    registrarError("No se pudieron cargar los datos del usuario", error);
  }
  return data;
}

export const cambiarPassword = (password_actual, password_nueva) =>
  api("/auth/password/", { method: "POST", body: { password_actual, password_nueva } });

export const solicitarResetPassword = (email) =>
  api("/auth/password-reset/", { method: "POST", body: { email }, auth: false });

export const confirmarResetPassword = (uid, token, password_nueva) =>
  api("/auth/password-reset/confirm/", {
    method: "POST",
    body: { uid, token, password_nueva },
    auth: false,
  });

export async function logout() {
  try {
    await api("/auth/logout/", {
      method: "POST",
      body: { refresh: getRefreshToken() },
    });
  } finally {
    clearSesion();
  }
}

export const obtenerUsuarioActual = () => api("/auth/me/");

export const obtenerCategorias = () => api("/inventario/categorias/");

export const listarCamiones = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/flota/camiones/${query ? `?${query}` : ""}`);
};

export const crearCamion = (payload) =>
  api("/flota/camiones/", { method: "POST", body: payload });

export const actualizarCamion = (id, payload) =>
  api(`/flota/camiones/${id}/`, { method: "PATCH", body: payload });

export const actualizarUbicacionCamion = (id, payload) =>
  api(`/flota/camiones/${id}/ubicacion/`, { method: "PATCH", body: payload });

export const eliminarCamion = (id) =>
  api(`/flota/camiones/${id}/`, { method: "DELETE" });

export const subirFotoCamion = (id, foto) => {
  const datos = new FormData();
  datos.append("foto", foto);
  return api(`/flota/camiones/${id}/foto/`, { method: "POST", body: datos });
};

export const eliminarFotoCamion = (id) =>
  api(`/flota/camiones/${id}/foto/eliminar/`, { method: "POST", body: {} });

export const listarBodegas = () => api("/inventario/bodegas/");

export const crearBodega = (payload) =>
  api("/inventario/bodegas/", { method: "POST", body: payload });

export const actualizarBodega = (id, payload) =>
  api(`/inventario/bodegas/${id}/`, { method: "PATCH", body: payload });

export const obtenerInventarioDelDia = (fecha) => api(`/inventario/inventario/?fecha=${fecha}`);

export const obtenerSaldos = (fecha) => api(`/inventario/saldos/?fecha=${fecha}`);

export const registrarMovimiento = (payload) =>
  api("/inventario/movimientos/", { method: "POST", body: payload });

export const actualizarMovimiento = (id, payload) =>
  api(`/inventario/movimientos/${id}/editar/`, { method: "POST", body: payload });

export const eliminarMovimiento = (id) =>
  api(`/inventario/movimientos/${id}/eliminar/`, { method: "POST" });

export const listarMovimientos = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/inventario/movimientos/${query ? `?${query}` : ""}`);
};

export const agregarSalidaCamion = (conteoId, payload) =>
  api(`/inventario/conteos/${conteoId}/salidas/`, { method: "POST", body: payload });

export const obtenerResumenSalidasCamiones = (fecha) =>
  api(`/inventario/salidas/resumen/${fecha ? `?fecha=${fecha}` : ""}`);

export const eliminarSalidaCamion = (salidaId) =>
  api(`/inventario/salidas/${salidaId}/`, { method: "DELETE" });

export const listarConteos = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/inventario/conteos/${query ? `?${query}` : ""}`);
};

export const registrarConteo = (payload) =>
  api("/inventario/conteos/", { method: "POST", body: payload });

export const actualizarConteo = (id, payload) =>
  api(`/inventario/conteos/${id}/`, { method: "PATCH", body: payload });

export const registrarJornadaRapida = (payload) =>
  api("/inventario/jornadas/registro-rapido/", { method: "POST", body: payload });

export const cerrarJornada = ({ fecha, observaciones = "", conteo_fisico = {} }) =>
  api("/inventario/jornadas/cerrar/", {
    method: "POST",
    body: { fecha, observaciones, conteo_fisico },
  });

export const obtenerPerfil = () => api("/gamificacion/perfil/");

export const obtenerInsignias = () => api("/gamificacion/insignias/");

export const obtenerInsigniasConseguidas = () => api("/gamificacion/insignias/conseguidas/");

export const obtenerEventos = () => api("/gamificacion/eventos/");

export const obtenerMisiones = () => api("/gamificacion/misiones/");

export const obtenerEventosGamificacion = (limit = 12) =>
  api(`/gamificacion/eventos/?limit=${limit}`);

export const crearMision = (payload) =>
  api("/gamificacion/misiones/", { method: "POST", body: payload });

export const obtenerResumenEstadistico = (fecha) =>
  api(`/estadisticas/resumen/${fecha ? `?fecha=${fecha}` : ""}`);

export const listarUsuarios = () => api("/users/");

export const crearUsuario = (payload) =>
  api("/users/", { method: "POST", body: payload });

export const actualizarUsuario = (id, payload) =>
  api(`/users/${id}/`, { method: "PATCH", body: payload });

export const eliminarUsuario = (id) =>
  api(`/users/${id}/`, { method: "DELETE" });

export const listarPerfiles = () => api("/users/perfiles/");

export const actualizarMiPerfil = (payload) =>
  api("/users/me/", {
    method: typeof FormData !== "undefined" && payload instanceof FormData ? "POST" : "PATCH",
    body: payload,
  });

export const listarAuditoria = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/auditoria/logs/${query ? `?${query}` : ""}`);
};

export const historialCargos = (usuarioId) =>
  api(`/users/cargos/${usuarioId ? `?usuario=${usuarioId}` : ""}`);

export const elegibilidad = (usuarioId) =>
  api(`/users/elegibilidad/${usuarioId ? `?usuario=${usuarioId}` : ""}`);

export const listarAsistencia = () => api("/users/asistencia/");

export const registrarAsistencia = (payload) =>
  api("/users/asistencia/", { method: "POST", body: payload });

// Personal y asistencia administrada por Gustavo (sólo su cuenta).
export const listarUsuariosAsistencia = () => api("/users/asistencia/usuarios/");

export const listarPersonalAsistencia = (fecha) =>
  api(`/users/asistencia/personal/${fecha ? `?fecha=${fecha}` : ""}`);

export const agregarPersonalAsistencia = (usuario) =>
  api("/users/asistencia/personal/", { method: "POST", body: { usuario } });

export const quitarPersonalAsistencia = (id) =>
  api(`/users/asistencia/personal/${id}/`, { method: "DELETE" });

export const obtenerAsistenciaPersonalDia = (fecha) =>
  api(`/users/asistencia/personal/dia/${fecha ? `?fecha=${fecha}` : ""}`);

export const registrarAsistenciaPersonal = (payload) =>
  api("/users/asistencia/personal/dia/", { method: "POST", body: payload });

export const historialAsistenciaPersonal = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/users/asistencia/personal/historial/${query ? `?${query}` : ""}`);
};

export const validarMovimiento = (movimientoId) =>
  api(`/gamificacion/movimientos/${movimientoId}/validar/`, { method: "POST" });

export const solicitarAjuste = (movimientoId, cambios, motivo) =>
  api(`/inventario/movimientos/${movimientoId}/solicitar-ajuste/`, {
    method: "POST",
    body: { cambios, motivo },
  });

export const listarAjustes = () => api("/inventario/ajustes/");

export const listarPedidos = () => api("/pedidos/");

export const crearPedido = (payload) =>
  api("/pedidos/admin/", { method: "POST", body: payload });

export const actualizarPedido = (id, payload) =>
  api(`/pedidos/${id}/`, { method: "PATCH", body: payload });

export const eliminarPedido = (id) =>
  api(`/pedidos/${id}/`, { method: "DELETE" });

export const obtenerIntegracionesChatfuel = () => api("/pedidos/integraciones/chatfuel/");

export const probarIntegracionChatfuel = () =>
  api("/pedidos/integraciones/chatfuel/probar/", { method: "POST", body: {} });

export const listarCursos = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([key, value]) => {
    if (value) params.append(key, value);
  });
  const query = params.toString();
  return api(`/capacitaciones/cursos/${query ? `?${query}` : ""}`);
};

export const obtenerCurso = (id, todos = false) =>
  api(`/capacitaciones/cursos/${id}/${todos ? "?todos=1" : ""}`);

export const crearCurso = (payload) =>
  api("/capacitaciones/cursos/", { method: "POST", body: payload });

export const inscribirseCurso = (id) =>
  api(`/capacitaciones/cursos/${id}/inscribirse/`, { method: "POST", body: {} });

export const completarLeccion = (id) =>
  api(`/capacitaciones/lecciones/${id}/completar/`, { method: "POST", body: {} });

export const evaluarCurso = (id, respuestas) =>
  api(`/capacitaciones/cursos/${id}/evaluar/`, { method: "POST", body: { respuestas } });

export const misInscripciones = () => api("/capacitaciones/inscripciones/");

export const misCertificados = () => api("/capacitaciones/certificados/");

export const resumenCapacitaciones = () => api("/capacitaciones/resumen/");

export const crearLeccion = (payload) =>
  api("/capacitaciones/lecciones/", { method: "POST", body: payload });

export const crearPregunta = (payload) =>
  api("/capacitaciones/preguntas/", { method: "POST", body: payload });

export const inscripcionesAdmin = () => api("/capacitaciones/admin/inscripciones/");
