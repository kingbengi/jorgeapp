/* Componentes reutilizables del Design System JORGEGAS.
   Conservan las props públicas existentes para no romper los paneles actuales. */

import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./Lucide";
import {
  formatearFecha,
  rarezaDeInsignia,
  RAREZAS,
  rangoVisual,
} from "../../game/config";

function usarEntrada(reduced) {
  return reduced
    ? {}
    : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.22 } };
}

export function StatCard({ icono = "chispa", etiqueta, valor, nota, color, fondo, textoColor }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      {...usarEntrada(reduce)}
      className="jg-stat"
      style={{ "--stat-color": color, "--stat-bg": fondo, "--stat-fg": textoColor }}
    >
      <span className="jg-stat__icono"><GameIcon name={icono} size={20} /></span>
      <span className="min-w-0">
        <span className="jg-stat__etiqueta">{etiqueta}</span>
        <span className="jg-stat__valor">{valor ?? "—"}</span>
        {nota && <small className="jg-muted" style={{ display: "block", fontSize: "0.7rem" }}>{nota}</small>}
      </span>
    </motion.div>
  );
}

export function LoadingSkeleton({ lineas = 3 }) {
  return (
    <div className="jg-grid" role="status" aria-label="Cargando datos">
      {Array.from({ length: lineas }).map((_, i) => (
        <div key={i} className="jg-skeleton" style={{ height: i === 0 ? 90 : 56 }} />
      ))}
    </div>
  );
}

export function EmptyState({ icono = "caja", titulo, mensaje, accion }) {
  return (
    <div className="jg-vacio">
      <GameIcon name={icono} size={34} />
      <strong>{titulo}</strong>
      {mensaje && <p>{mensaje}</p>}
      {accion && <div style={{ marginTop: 16 }}>{accion}</div>}
    </div>
  );
}

export function LevelBadge({ nivel = 1, rango, compacta = false }) {
  const info = rangoVisual(nivel, rango);
  return (
    <span
      className="jg-chip"
      style={{ color: info.color, borderColor: `${info.color}66`, background: `${info.color}18` }}
      title={`Rango de progresión: ${info.nombre}`}
    >
      <GameIcon name="star" size={compacta ? 12 : 14} />
      {compacta ? `Nv. ${nivel}` : `${info.nombre} · Nv. ${nivel}`}
    </span>
  );
}

export function XPProgressBar({ progreso = {}, compacta = false }) {
  const reduce = useReducedMotion();
  const porcentaje = Math.max(0, Math.min(Number(progreso.progreso) || 0, 100));
  const xpActual = progreso.xp_actual ?? 0;
  const xpSiguiente = progreso.xp_siguiente;

  return (
    <div className={compacta ? "" : "jg-card"} style={compacta ? undefined : { boxShadow: "none" }}>
      <div className="jg-row" style={{ justifyContent: "space-between", marginBottom: 8, fontSize: "0.78rem" }}>
        <strong style={{ color: "var(--xp)" }}><GameIcon name="xp" size={14} /> {xpActual} XP</strong>
        <span className="jg-muted">
          {xpSiguiente != null ? `Siguiente: ${xpSiguiente} XP` : "Rango máximo"}
        </span>
      </div>
      <div className="jg-barra jg-barra--xp" role="progressbar" aria-valuenow={porcentaje} aria-valuemin="0" aria-valuemax="100">
        <motion.span
          initial={false}
          animate={{ width: `${porcentaje}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.45, ease: "easeOut" }}
        />
      </div>
      {!compacta && (
        <small className="jg-muted" style={{ display: "block", marginTop: 6 }}>
          {porcentaje}% hacia el nivel {progreso.nivel_siguiente ?? "máximo"}
        </small>
      )}
    </div>
  );
}

export function PJGWallet({ saldo = 0, etiqueta = "Puntos Jorge Gas" }) {
  const reduce = useReducedMotion();
  return (
    <motion.div {...usarEntrada(reduce)} className="jg-wallet">
      <span className="jg-moneda" aria-hidden="true"><GameIcon name="moneda" size={22} /></span>
      <span className="min-w-0">
        <span className="jg-wallet__etiqueta">{etiqueta}</span>
        <span className="jg-wallet__saldo">{Number(saldo || 0).toLocaleString("es-CL")}</span>
      </span>
    </motion.div>
  );
}

export function RankFrame({ rango, children, className = "" }) {
  const info = rangoVisual(rango?.nivel, rango?.nombre);
  return (
    <div
      className={`jg-rango-frame ${className}`}
      style={{ "--rango-color": info.color }}
    >
      {children}
    </div>
  );
}

export function AchievementBadge({ insignia, consegida = false, fechaConcesion }) {
  const reduce = useReducedMotion();
  const rareza = RAREZAS[rarezaDeInsignia(insignia)] || RAREZAS.COMUN;
  return (
    <motion.article
      {...usarEntrada(reduce)}
      className={`jg-logro${consegida ? "" : " bloqueado"}`}
      style={{ "--rareza": rareza.color }}
      aria-label={`${insignia?.titulo || "Insignia"} · ${rareza.etiqueta}${consegida ? " · obtenida" : " · bloqueada"}`}
    >
      <span className="jg-logro__icono">
        <GameIcon name={consegida ? "medalla" : "candado"} size={26} />
      </span>
      <span className="jg-logro__rareza">{rareza.etiqueta}</span>
      <h3>{insignia?.titulo || "Insignia"}</h3>
      <p>{insignia?.descripcion || "Sin descripción disponible."}</p>
      {consegida && fechaConcesion && (
        <small className="jg-muted">Desbloqueada: {formatearFecha(fechaConcesion)}</small>
      )}
    </motion.article>
  );
}

const DIFICULTAD = (objetivo = 1) => (objetivo >= 10 ? "Alta" : objetivo >= 5 ? "Media" : "Baja");

export function MissionCard({ mision, progreso = {}, onVer }) {
  const reduce = useReducedMotion();
  const porcentaje = progreso.objetivo
    ? Math.min(100, Math.round((progreso.actual / progreso.objetivo) * 100))
    : 0;
  return (
    <motion.article {...usarEntrada(reduce)} className="jg-mision">
      <span className="jg-mision__icono">
        <GameIcon name={progreso.completo ? "check" : "objetivo"} size={22} />
      </span>
      <div className="jg-mision__body">
        <div className="jg-mision__titulo">
          <h3>{mision.titulo}</h3>
          {progreso.completo ? (
            <span className="jg-chip jg-chip--exito"><GameIcon name="check" size={12} /> Completada</span>
          ) : (
            <span className="jg-chip">Dificultad {DIFICULTAD(mision.objetivo)}</span>
          )}
        </div>
        <p>{mision.descripcion}</p>
        <div className="jg-barra jg-barra--xp jg-mision__barra" role="progressbar" aria-valuenow={porcentaje} aria-valuemin="0" aria-valuemax="100">
          <motion.span
            initial={false}
            animate={{ width: `${porcentaje}%` }}
            transition={reduce ? { duration: 0 } : { duration: 0.35 }}
          />
        </div>
        <div className="jg-mision__num">
          <span>{progreso.actual ?? 0} / {progreso.objetivo ?? mision.objetivo ?? 1}</span>
          <span>{porcentaje}%</span>
        </div>
        <div className="jg-mision__meta">
          <span className="jg-chip jg-chip--xp">+{mision.recompensa_xp} XP</span>
          <span className="jg-chip jg-chip--oro">+{mision.recompensa_monedas} PJG</span>
          <span className="jg-chip"><GameIcon name="reloj" size={12} /> {mision.frecuencia === "DIARIA" ? "Diaria" : mision.frecuencia === "UNICA" ? "Única" : "Semanal"}</span>
          {onVer && (
            <button type="button" className="jg-chip" style={{ cursor: "pointer" }} onClick={() => onVer(mision)}>
              Ver detalle <GameIcon name="flecha" size={12} />
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}

/** Progreso diario simple, calculado solo con datos que llegan del backend. */
export function DailyProgress({ actual = 0, objetivo = 0, etiqueta = "Progreso diario" }) {
  const reduce = useReducedMotion();
  const meta = Math.max(Number(objetivo) || 0, 0);
  const valor = Math.max(Number(actual) || 0, 0);
  const pct = meta > 0 ? Math.min(100, Math.round((valor * 100) / meta)) : 0;
  return (
    <div className="jg-card">
      <div className="jg-row" style={{ justifyContent: "space-between", marginBottom: 8, fontSize: "0.78rem" }}>
        <strong>{etiqueta}</strong>
        <span className="jg-num jg-muted">{valor} / {meta || "—"}</span>
      </div>
      <div className="jg-barra" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100">
        <motion.span initial={false} animate={{ width: `${pct}%` }} transition={reduce ? { duration: 0 } : { duration: 0.4 }} />
      </div>
    </div>
  );
}

function CilindroSVG({ color = "#FF6B00", etiqueta = "5" }) {
  return (
    <svg viewBox="0 0 80 120" width="64" role="img" aria-label={`Cilindro de ${etiqueta} kg`}>
      <defs>
        <linearGradient id={`cil-${etiqueta}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.35" />
          <stop offset="0.35" stopColor={color} />
          <stop offset="0.7" stopColor="#ffb774" />
          <stop offset="1" stopColor="#000" stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <rect x="24" y="6" width="32" height="12" rx="4" fill="#64748b" />
      <rect x="16" y="16" width="48" height="94" rx="12" fill={`url(#cil-${etiqueta})`} stroke="rgba(255,255,255,.28)" />
      <rect x="24" y="34" width="32" height="40" rx="6" fill="rgba(15,16,20,.55)" />
      <text x="40" y="52" textAnchor="middle" fontSize="18" fontWeight="900" fill="#fff">{etiqueta}</text>
      <text x="40" y="66" textAnchor="middle" fontSize="9" fontWeight="700" fill="#ffd7ad">KG</text>
    </svg>
  );
}

export function InventoryCard({ categoria, llenos = 0, vacios = 0, color = "#FF6B00" }) {
  const nombre = categoria?.nombre || categoria || "Categoría";
  const kg = String(categoria?.slug || categoria?.nombre || "").match(/\d+/)?.[0] || "45";
  return (
    <article className="jg-cilindro">
      <div className="jg-cilindro__figura jg-anim-flotar"><CilindroSVG etiqueta={kg} color={color} /></div>
      <h3>{nombre}</h3>
      <div className="jg-cilindro__nums">
        <span className="jg-cilindro__num"><strong style={{ color: "var(--exito)" }}>{llenos}</strong><small>Llenos</small></span>
        <span className="jg-cilindro__num"><strong style={{ color: "var(--info)" }}>{vacios}</strong><small>Vacíos</small></span>
      </div>
      <span className="jg-chip" style={{ marginTop: 12 }}>Total: {Number(llenos) + Number(vacios)}</span>
    </article>
  );
}

export function Leaderboard({ entradas = [] }) {
  if (entradas.length === 0) {
    return <EmptyState icono="trofeo" titulo="Sin clasificación disponible" mensaje="Aún no hay datos de clasificación en el sistema." />;
  }
  const podio = entradas.slice(0, 3);
  const resto = entradas.slice(3);
  return (
    <div>
      <div className="jg-podio" style={{ minHeight: 160 }}>
        {podio.map((entrada, i) => (
          <div key={entrada.id ?? i} className="jg-podio__item">
            <div className="jg-podio__puesto">{["🥇", "🥈", "🥉"][i]}</div>
            <div style={{ fontWeight: 800, fontSize: "0.85rem", margin: "6px 0" }}>{entrada.nombre}</div>
            <div className="jg-podio__valor jg-num">{entrada.valor} {entrada.unidad || "XP"}</div>
          </div>
        ))}
      </div>
      {resto.length > 0 && (
        <ul className="jg-lista" style={{ marginTop: 16 }}>
          {resto.map((entrada, i) => (
            <li key={entrada.id ?? i}>
              <span><strong>#{i + 4}</strong> {entrada.nombre}</span>
              <span className="jg-num">{entrada.valor} {entrada.unidad || "XP"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const CHISPAS = [
  [-90, -70], [-50, -110], [10, -120], [70, -100], [100, -50],
  [-100, 10], [110, 20], [-70, 70], [80, 80], [20, 110],
];

export function RewardModal({ recompensa, onClose }) {
  const reduce = useReducedMotion();
  if (!recompensa) return null;
  return (
    <div className="jg-recompensa-backdrop" role="dialog" aria-modal="true" aria-label="Recompensa obtenida">
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24 }}
        className="jg-recompensa"
      >
        {!reduce && CHISPAS.map(([dx, dy], i) => (
          <span
            key={i}
            className="jg-recompensa__chispa"
            style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, animationDelay: `${i * 45}ms` }}
          />
        ))}
        <div className="jg-recompensa__icono"><GameIcon name={recompensa.icono || "chispa"} size={42} /></div>
        <p className="jg-section-title" style={{ justifyContent: "center" }}>{recompensa.etiqueta || "¡Logro desbloqueado!"}</p>
        <h2>{recompensa.titulo}</h2>
        <p>{recompensa.detalle}</p>
        <button type="button" className="jg-btn" style={{ marginTop: 24 }} onClick={onClose}>Continuar</button>
      </motion.div>
    </div>
  );
}
