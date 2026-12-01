import GameIcon from "../components/game/Lucide";
import { EmptyState, LoadingSkeleton } from "../components/game/Basicos";
import { API_ORIGIN } from "../api";
import { esAdmin, fechaLocalISO, formatearFechaHora, iniciales, progresoMision } from "../game/config";

function nombreCorto(nombre = "") {
  return nombre.trim().split(/\s+/)[0] || "compañero";
}

const CARGOS = {
  BODEGUERO: "Bodeguero",
  SUBENCARGADO_BODEGA: "Subencargado de bodega",
  ENCARGADO_BODEGA: "Encargado de bodega",
  ENCARGADO_PROGRAMA: "Encargado del programa",
  MECANICO: "Mecánico",
};

function cargoAmable(perfil, esAdminUser) {
  if (esAdminUser) return "Encargado del programa";
  const codigo = String(perfil?.cargo_efectivo || perfil?.cargo_codigo || "").toUpperCase();
  return CARGOS[codigo] || perfil?.cargo || "Tu cargo";
}

const ETIQUETA_EVENTO = {
  XP_OTORGADO: "XP ganada",
  MOVIMIENTO_REGISTRADO: "Movimiento registrado",
  MISSION_COMPLETADA: "Misión completada",
  BADGE_OTORGADO: "Insignia obtenida",
};

function etiquetaEvento(evento) {
  if (evento?.descripcion) return evento.descripcion;
  const base = ETIQUETA_EVENTO[evento?.tipo] || "Actividad";
  return evento?.origen_tipo ? `${base} · ${evento.origen_tipo}` : base;
}

export default function Dashboard({ datos, usuario, cargando, error, onNavegar }) {
  if (cargando) return <LoadingSkeleton lineas={4} />;
  if (error) return <EmptyState icono="alerta" titulo="No pudimos cargar tu inicio" mensaje={error} />;

  const perfil = datos.perfil || {};
  const eventos = datos.eventos || [];
  const progreso = perfil.progreso_nivel || {};
  const nombre = perfil.usuario_nombre || usuario?.nombre || "";
  const nivel = perfil.nivel || 1;
  const rango = perfil.rango || `Nivel ${nivel}`;
  const fotoRaw = usuario?.foto || perfil?.foto || "";
  const foto = fotoRaw ? (fotoRaw.startsWith("http") ? fotoRaw : `${API_ORIGIN}${fotoRaw.startsWith("/") ? "" : "/"}${fotoRaw}`) : "";

  const diarias = (datos.misiones || [])
    .filter((m) => m.frecuencia === "DIARIA")
    .map((m) => ({
      ...m,
      avance:
        m.actual !== undefined
          ? { actual: m.actual, objetivo: m.objetivo, completo: m.completada, periodo: m.periodo }
          : progresoMision(m, eventos),
    }))
    .slice(0, 2);

  const logros = (datos.insigniasConseguidas || [])
    .slice()
    .sort((a, b) => new Date(b.fecha_concesion) - new Date(a.fecha_concesion))
    .slice(0, 3)
    .map((c) => c.insignia)
    .filter(Boolean);

  const actividad = [...(datos.eventos || [])]
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
    .slice(0, 5);

  const accesos = [
    { id: "misiones", titulo: "Misiones", texto: "Cumple metas y gana puntos", icono: "objetivo", color: "#8B5CF6", bg: "rgba(139,92,246,.14)" },
    { id: "inventario", titulo: "Bodega", texto: "Cuenta los cilindros", icono: "caja", color: "#22C55E", bg: "rgba(34,197,94,.14)" },
    { id: "capacitaciones", titulo: "Aprender", texto: "Nuevos cursos para ti", icono: "libro", color: "#38BDF8", bg: "rgba(56,189,248,.14)" },
  ];
  if (esAdmin(usuario)) {
    accesos.push({ id: "admin", titulo: "Administrar", texto: "Mira cómo va el equipo", icono: "consola", color: "#FFC107", bg: "rgba(255,193,7,.14)" });
  }

  const falta = progreso.xp_siguiente != null
    ? Math.max(0, Number(progreso.xp_siguiente) - Number(progreso.xp_actual || 0))
    : 0;

  return (
    <div>
      <section className="jg-simple-hero" aria-label="Tu resumen">
        <div className="jg-simple-avatar" style={{ overflow: "hidden" }}>
          {foto ? <img src={foto} alt={`Foto de ${nombre}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (iniciales(nombre) || "JG")}
        </div>

        <div className="jg-simple-saludo">
          <p className="jg-muted" style={{ fontSize: "0.75rem", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>
            Tu espacio
          </p>
          <h1>¡Hola, {nombreCorto(nombre)}!</h1>
          <p>{cargoAmable(perfil, esAdmin(usuario))} · {perfil.departamento || "JORGEGAS"}</p>
          <div className="jg-simple-nivel">
            <span className="jg-chip jg-chip--xp"><GameIcon name="star" size={14} /> Nivel {nivel}</span>
            <span className="jg-chip">{rango}</span>
            <span className="jg-chip jg-chip--oro"><GameIcon name="moneda" size={14} /> {Number(perfil.monedas_gas_coin || 0).toLocaleString("es-CL")} puntos</span>
          </div>
        </div>

        <div className="jg-simple-barra">
          <div className="jg-simple-barra__cabecera">
            <strong style={{ color: "var(--xp)" }}><GameIcon name="xp" size={16} /> {perfil.xp || 0} XP</strong>
            <span className="jg-muted">
              {progreso.xp_siguiente != null ? `Te faltan ${falta} XP` : "¡Máximo alcanzado!"}
            </span>
          </div>
          <div className="jg-barra jg-barra--xp" role="progressbar" aria-valuenow={progreso.progreso || 0} aria-valuemin="0" aria-valuemax="100">
            <span style={{ width: `${Math.min(100, Number(progreso.progreso) || 0)}%` }} />
          </div>
          <small>
            {progreso.nivel_siguiente
              ? `Vas al nivel ${progreso.nivel_siguiente}. ¡Sigue así!`
              : "Has llegado al último nivel."}
          </small>
        </div>
      </section>

      <div className="jg-simple-tiles">
        {accesos.map((acceso) => (
          <button
            key={acceso.id}
            type="button"
            className="jg-simple-tile"
            style={{ "--tile-color": acceso.color, "--tile-bg": acceso.bg }}
            onClick={() => onNavegar(acceso.id)}
          >
            <span className="jg-simple-tile__icono"><GameIcon name={acceso.icono} size={28} /></span>
            <strong>{acceso.titulo}</strong>
            <small>{acceso.texto}</small>
          </button>
        ))}
      </div>

      <div className="jg-simple-titulo">
        <h2>Misiones de hoy</h2>
        <button type="button" className="jg-chip" style={{ cursor: "pointer" }} onClick={() => onNavegar("misiones")}>
          Ver todas <GameIcon name="flecha" size={13} />
        </button>
      </div>

      {diarias.length ? (
        <div className="jg-simple-lista">
          {diarias.map((mision) => {
            const actual = mision.avance.actual || 0;
            const objetivo = mision.avance.objetivo || mision.objetivo || 1;
            const pct = Math.min(100, Math.round((actual / objetivo) * 100));
            return (
              <div key={mision.id} className="jg-simple-item">
                <span className="jg-simple-item__icono">
                  <GameIcon name={mision.avance.completo ? "check" : "objetivo"} size={22} />
                </span>
                <div className="jg-simple-item__cuerpo">
                  <strong>{mision.titulo}</strong>
                  <small>
                    {mision.avance.completo
                      ? "¡Listo! Ya ganaste tu recompensa."
                      : `${actual} de ${objetivo} · +${mision.recompensa_xp} XP y +${mision.recompensa_monedas} puntos`}
                  </small>
                  <div className="jg-barra jg-barra--xp" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </div>
                {mision.avance.completo && <span className="jg-chip jg-chip--exito">¡Hecho!</span>}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icono="objetivo" titulo="Hoy no hay misiones" mensaje="Cuando configures misiones, aparecerán aquí." />
      )}

      <div className="jg-simple-titulo">
        <h2>Tus medallas</h2>
        <button type="button" className="jg-chip" style={{ cursor: "pointer" }} onClick={() => onNavegar("logros")}>
          Ver todas <GameIcon name="flecha" size={13} />
        </button>
      </div>

      {logros.length ? (
        <div className="jg-simple-medallas">
          {logros.map((insignia) => (
            <div key={insignia.id} className="jg-simple-medalla">
              <span><GameIcon name="medalla" size={24} /></span>
              <small>{insignia.titulo}</small>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icono="medalla" titulo="Aún no tienes medallas" mensaje="Completa operaciones para conseguir la primera." />
      )}

      <div className="jg-simple-titulo">
        <h2>Actividad reciente</h2>
        <span className="jg-chip">Feed real</span>
      </div>

      {actividad.length ? (
        <div className="jg-simple-lista">
          {actividad.map((evento) => (
            <div key={evento.id} className="jg-simple-item">
              <span className="jg-simple-item__icono">
                <GameIcon
                  name={evento.tipo === "BADGE_OTORGADO" ? "medalla" : evento.tipo === "MISSION_COMPLETADA" ? "objetivo" : "chispa"}
                  size={22}
                />
              </span>
              <div className="jg-simple-item__cuerpo">
                <strong>{etiquetaEvento(evento)}</strong>
                <small>{formatearFechaHora(evento.fecha)}</small>
              </div>
              {evento.puntos > 0 && <span className="jg-chip jg-chip--xp">+{evento.puntos} XP</span>}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icono="historial" titulo="Aún no hay actividad" mensaje="Cuando registres operaciones verificadas, verás aquí tus recompensas y eventos." />
      )}

      <p className="jg-muted" style={{ fontSize: "0.72rem", marginTop: 24 }}>
        Todo lo que ves aquí viene de tus registros reales del {fechaLocalISO()}.
      </p>
    </div>
  );
}
