/* Configuración visual reutilizable de la experiencia JORGEGAS.
   Solo presenta datos del backend: no crea XP, PJG, rangos operativos ni permisos. */

export const RANGOS = [
  { nivel: 1, nombre: "Recluta", color: "#94A3B8", icono: "recluta" },
  { nivel: 2, nombre: "Aprendiz", color: "#22C55E", icono: "aprendiz" },
  { nivel: 3, nombre: "Operador", color: "#38BDF8", icono: "operador" },
  { nivel: 4, nombre: "Especialista", color: "#0EA5E9", icono: "especialista" },
  { nivel: 5, nombre: "Veterano", color: "#8B5CF6", icono: "veterano" },
  { nivel: 6, nombre: "Experto", color: "#A855F7", icono: "experto" },
  { nivel: 7, nombre: "Maestro", color: "#EC4899", icono: "maestro" },
  { nivel: 8, nombre: "Élite", color: "#FF9500", icono: "elite" },
  { nivel: 9, nombre: "Leyenda", color: "#FFC107", icono: "leyenda" },
  { nivel: 10, nombre: "Leyenda JorgeGas", color: "#FF6B00", icono: "supremo" },
];

export const RAREZAS = {
  COMUN: { etiqueta: "Común", color: "#94A3B8" },
  POCO_COMUN: { etiqueta: "Poco común", color: "#22C55E" },
  RARO: { etiqueta: "Raro", color: "#38BDF8" },
  EPICO: { etiqueta: "Épico", color: "#8B5CF6" },
  LEGENDARIO: { etiqueta: "Legendario", color: "#FFC107" },
  MITICO: { etiqueta: "Mítico", color: "#FF6B00" },
};

// Clasificación visual de insignias existentes. No altera criterios ni recompensas.
const RAREZA_POR_CRITERIO = {
  PRIMER_MOVIMIENTO: "COMUN",
  XP_50: "POCO_COMUN",
  NIVEL_3: "RARO",
  PRIMER_CURSO: "POCO_COMUN",
  CINCO_CURSOS: "EPICO",
};

export function rarezaDeInsignia(insignia) {
  const clave = insignia?.clave || "";
  if (RAREZA_POR_CRITERIO[clave]) return RAREZA_POR_CRITERIO[clave];
  const valor = Number(insignia?.criterio?.valor ?? 0);
  if (valor >= 100) return "LEGENDARIO";
  if (valor >= 25) return "EPICO";
  if (valor >= 10) return "RARO";
  if (valor >= 3) return "POCO_COMUN";
  return "COMUN";
}

export function rangoVisual(nivel, tituloBackend) {
  const numero = Math.max(Number(nivel) || 1, 1);
  const predefinido = RANGOS[numero - 1] || RANGOS[RANGOS.length - 1];
  return { ...predefinido, nombre: tituloBackend || predefinido.nombre, nivel: numero };
}

export function esAdmin(usuario) {
  const roles = usuario?.roles || [];
  return Boolean(
    usuario?.is_superuser || roles.some((rol) => ["ADMINISTRADOR", "ADMIN"].includes(String(rol).toUpperCase()))
  );
}

// El backend expone `es_gustavo` en /auth/me/. El email es un respaldo para
// sesiones guardadas antes de que existiera ese campo (hasta el próximo login).
export function esGustavo(usuario) {
  if (!usuario) return false;
  if (usuario.es_gustavo != null) return Boolean(usuario.es_gustavo);
  const email = String(usuario.email || "").toLowerCase();
  return email === "gustavo.bodega@jorgegas.cl";
}

// Solo la cuenta de Loreta puede ver el módulo de pedidos.
export function esLoreto(usuario) {
  if (!usuario) return false;
  if (usuario.es_loreto != null) return Boolean(usuario.es_loreto);
  const email = String(usuario.email || "").toLowerCase();
  const username = String(usuario.username || "").toLowerCase();
  return email === "loreto.secretaria@jorgegas.cl" || username === "loreto.secretaria";
}

/* Registro de módulos. Las rutas operativas existentes conservan su clave
   (inventario, capacitaciones). Los módulos sin backend disponible se marcan
   como pendientes y nunca muestran datos inventados. */
export const MODULOS = [
  { id: "dashboard", etiqueta: "Inicio", corta: "Inicio", icono: "dashboard", grupo: "PRINCIPAL" },
  { id: "misiones", etiqueta: "Misiones", corta: "Misiones", icono: "objetivo", grupo: "PRINCIPAL" },
  { id: "inventario", etiqueta: "Bodega", corta: "Bodega", icono: "caja", grupo: "PRINCIPAL" },
  { id: "conteo", etiqueta: "Conteo de bodega", corta: "Conteo", icono: "check", grupo: "PRINCIPAL" },
  { id: "capacitaciones", etiqueta: "Aprender", corta: "Aprender", icono: "libro", grupo: "PRINCIPAL" },
  { id: "perfil", etiqueta: "Mi personaje", corta: "Yo", icono: "usuario", grupo: "PRINCIPAL" },
  { id: "movimientos", etiqueta: "Movimientos", corta: "Movs", icono: "flecha", grupo: "MÁS" },
  { id: "flota", etiqueta: "Vehículos", corta: "Vehículos", icono: "camion", grupo: "MÁS" },
  { id: "logros", etiqueta: "Mis logros", corta: "Logros", icono: "medalla", grupo: "MÁS" },
  { id: "pjg", etiqueta: "Mis puntos", corta: "Puntos", icono: "moneda", grupo: "MÁS" },
  { id: "clasificacion", etiqueta: "Ranking", corta: "Ranking", icono: "trofeo", grupo: "MÁS" },
  { id: "notificaciones", etiqueta: "Avisos", corta: "Avisos", icono: "campana", grupo: "MÁS" },
  { id: "admin", etiqueta: "Administrar", corta: "Panel", icono: "consola", grupo: "MÁS", soloAdmin: true },
  { id: "pedidos", etiqueta: "Pedidos", corta: "Pedidos", icono: "tabla", grupo: "MÁS", soloLoreto: true },
  { id: "mapa", etiqueta: "Mapa", corta: "Mapa", icono: "mapa", grupo: "MÁS", soloLoreto: true },
  { id: "integraciones", etiqueta: "Integraciones", corta: "Integraciones", icono: "consola", grupo: "MÁS", soloLoreto: true },
  { id: "taller", etiqueta: "Taller", icono: "llave", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
  { id: "seguridad", etiqueta: "Seguridad", icono: "escudo", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
  { id: "clientes", etiqueta: "Clientes", icono: "usuarios", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
  { id: "proveedores", etiqueta: "Proveedores", icono: "camion", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
  { id: "torneos", etiqueta: "Torneos", icono: "relampago", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
  { id: "tienda", etiqueta: "Tienda", icono: "tienda", grupo: "PRÓXIMAMENTE", estado: "pendiente" },
];

export const GRUPOS = ["PRINCIPAL", "MÁS", "PRÓXIMAMENTE"];

export function modulosPara(usuario) {
  if (esLoreto(usuario)) {
    return MODULOS.filter((modulo) => ["pedidos", "mapa", "integraciones"].includes(modulo.id));
  }
  return MODULOS.filter(
    (modulo) =>
      (!modulo.soloAdmin || esAdmin(usuario)) && (!modulo.soloLoreto || esLoreto(usuario))
  );
}

/* --------------------------------------------------------------------------
   Utilidades de presentación
   -------------------------------------------------------------------------- */

export function iniciales(nombre = "") {
  return String(nombre)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() || "")
    .join("");
}

export function formatearFecha(valor) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatearFechaHora(valor) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fechaLocalISO(fecha = new Date()) {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

export const PERIODO_UNICO_MISION = "2000-01-01";

export function periodoMision(frecuencia, ahora = new Date()) {
  if (frecuencia === "UNICA") return PERIODO_UNICO_MISION;
  if (frecuencia === "DIARIA") return fechaLocalISO(ahora);
  if (frecuencia === "SEMANAL") {
    const inicio = new Date(ahora);
    // El backend usa weekday(): la semana empieza el lunes, no el domingo.
    inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7));
    return fechaLocalISO(inicio);
  }
  return null;
}

/* Replica la lógica de consulta del backend (gamificacion.services) sobre
   eventos reales; no concede ni calcula recompensas. */
export function progresoMision(mision, eventos = []) {
  const periodo = periodoMision(mision.frecuencia);
  if (!periodo) return { actual: 0, objetivo: mision.objetivo || 1, completo: false, periodo };
  const tipos = mision.metrica === "REGISTROS"
    ? [mision.metrica, "MOVIMIENTO_REGISTRADO"]
    : [mision.metrica];
  const actual = eventos.filter(
    (evento) => tipos.includes(evento.tipo) && evento.periodo === periodo
  ).length;
  const completo = eventos.some(
    (evento) =>
      evento.tipo === "MISSION_COMPLETADA" &&
      Number(evento.origen_id) === Number(mision.id) &&
      evento.periodo === periodo
  );
  return {
    actual: Math.min(actual, mision.objetivo || 1),
    objetivo: mision.objetivo || 1,
    completo,
    periodo,
  };
}

export function eventosRecientes(eventos = [], limite = 5) {
  return [...eventos]
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
    .slice(0, limite);
}

export const categoricalIcon = {
  "5": "#FF9500",
  "11": "#FF6B00",
  "15": "#C2410C",
  "45": "#7C2D12",
};
