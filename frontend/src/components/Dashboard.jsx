import { Icon, Skeleton } from "./ui";
import { API_ORIGIN } from "../api";

function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "JG";
}

function roleLabel(roles = []) {
  if (roles.includes("ADMINISTRADOR") || roles.includes("ADMIN")) return "Encargado del programa";
  if (roles.includes("MECANICO")) return "Mecánico";
  return "Operario";
}

export default function Dashboard({
  usuario,
  perfil,
  insignias,
  misiones,
  resumenCap,
  cargando,
  onNavegar,
}) {
  const nombre = usuario?.nombre || perfil?.usuario_nombre || "Usuario";
  const roles = usuario?.roles || [];
  const rol = roleLabel(roles);
  const nivel = perfil?.nivel ?? 1;
  const xp = perfil?.xp ?? 0;
  const pjg = perfil?.monedas_gas_coin ?? 0;
  const fotoRaw = usuario?.foto || perfil?.foto || "";
  const foto = fotoRaw ? (fotoRaw.startsWith("http") ? fotoRaw : `${API_ORIGIN}${fotoRaw.startsWith("/") ? "" : "/"}${fotoRaw}`) : "";
  const progreso = perfil?.progreso_nivel ?? { progreso: 0, xp_siguiente: null, rango: `Nivel ${nivel}` };
  const rango = progreso.rango || `Nivel ${nivel}`;
  const xpSiguiente = progreso.xp_siguiente;
  const xpActual = progreso.xp_actual ?? xp;
  const pct = Math.max(0, Math.min(100, progreso.progreso ?? 0));

  const modulos = [
    { id: "inventario", icon: "inventory", title: "Inventario", desc: "Registrar movimientos, revisar existencias y cerrar jornada.", show: true },
    { id: "capacitaciones", icon: "training", title: "Capacitaciones", desc: "Cursos, progreso, evaluaciones y certificados.", show: true },
    { id: "misiones", icon: "trophy", title: "Misiones", desc: "Objetivos operativos y recompensas verificadas.", show: true },
    { id: "perfil", icon: "user", title: "Mi perfil", desc: "Nivel, XP, PJG, insignias y trayectoria.", show: true },
  ];

  return (
    <div className="jg-anim-entrar">
      <section className="jg-bienvenida">
        <div className="jg-rango-frame" style={{ "--rango-color": "var(--naranja)" }}>
          <div className="jg-avatar">
            {foto ? <img src={foto} alt={`Foto de ${nombre}`} /> : initials(nombre)}
          </div>
        </div>
        <div className="jg-bienvenida__info">
          <p className="jg-muted">Centro de operaciones</p>
          <h2>Hola, {nombre}</h2>
          <p>Tu turno está listo. Revisa tus misiones y mantén la bodega bajo control.</p>
          <div className="jg-bienvenida__etiquetas">
            <span className="jg-chip">{rol}</span>
            <span className="jg-chip jg-chip--xp">Nivel {nivel}</span>
            <span className="jg-chip">{rango}</span>
          </div>
        </div>
        <div className="jg-bienvenida__progreso">
          <header>
            <span>Progreso de experiencia</span>
            <strong className="jg-num">{xpActual} XP{xpSiguiente ? ` / ${xpSiguiente} XP` : ""}</strong>
          </header>
          <div className="jg-barra jg-barra--xp" aria-label="Progreso XP">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="jg-muted" style={{ marginTop: 8, fontSize: "0.78rem" }}>
            {xpSiguiente ? `Faltan ${Math.max(xpSiguiente - xpActual, 0)} XP para el siguiente nivel.` : "Has alcanzado el nivel máximo configurado."}
          </p>
        </div>
        <div className="jg-bienvenida__wallet">
          <div className="jg-wallet">
            <div className="jg-moneda">PJG</div>
            <div>
              <div className="jg-wallet__saldo jg-num">{pjg}</div>
              <div className="jg-wallet__etiqueta">Puntos Jorge Gas</div>
            </div>
          </div>
        </div>
      </section>

      <section className="jg-grid jg-grid--stats jg-panel">
        <Stat icon="star" label="XP acumulada" value={xp} color="var(--xp)" bg="rgba(139,92,246,.14)" />
        <Stat icon="coin" label="Saldo PJG" value={pjg} color="var(--oro)" bg="rgba(255,193,7,.14)" />
        <Stat icon="shield" label="Insignias" value={insignias?.length ?? 0} color="var(--naranja-brillo)" bg="rgba(255,107,0,.14)" />
        <Stat icon="training" label="Cursos completados" value={resumenCap?.completados ?? "—"} color="var(--exito)" bg="rgba(34,197,94,.14)" />
      </section>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <div>
              <h2 className="jg-section-title">Módulos disponibles</h2>
              <p className="jg-panel__sub">Acceso según tus permisos y funciones reales.</p>
            </div>
          </div>
          <div className="jg-grid jg-grid--cards">
            {modulos.filter((m) => m.show).map((m) => (
              <button key={m.id} className="jg-mision" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => onNavegar(m.id)}>
                <div className="jg-mision__icono"><Icon name={m.icon} /></div>
                <div className="jg-mision__body">
                  <div className="jg-mision__titulo"><h3>{m.title}</h3><span className="jg-chip">Abrir</span></div>
                  <p>{m.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <div>
              <h2 className="jg-section-title">Insignias</h2>
              <p className="jg-panel__sub">Logros desbloqueados por actividad verificada.</p>
            </div>
          </div>
          {cargando ? (
            <div className="jg-grid">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={58} />)}</div>
          ) : insignias?.length ? (
            <ul className="jg-lista">
              {insignias.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.insignia?.titulo || "Insignia"}</strong>
                    <small style={{ display: "block" }}>{item.insignia?.descripcion || item.motivo || "Logro obtenido"}</small>
                  </div>
                  <span className="jg-chip jg-chip--oro">Ganada</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="jg-vacio"><strong>Sin insignias aún</strong><p>Completa actividades verificadas para desbloquear tus primeras insignias.</p></div>
          )}
        </section>
      </div>

      <section className="jg-card jg-panel" style={{ marginTop: 20 }}>
        <div className="jg-panel__head">
          <div>
            <h2 className="jg-section-title">Misiones activas</h2>
            <p className="jg-panel__sub">Tareas reales configuradas en el sistema. Las recompensas se otorgan desde el backend.</p>
          </div>
          <button className="jg-btn jg-btn--ghost" onClick={() => onNavegar("misiones")}>Ver todas</button>
        </div>
        {misiones?.length ? (
          <div className="jg-grid jg-grid--cards">
            {misiones.slice(0, 4).map((m) => (
              <article key={m.id} className="jg-mision">
                <div className="jg-mision__icono"><Icon name="trophy" /></div>
                <div className="jg-mision__body">
                  <div className="jg-mision__titulo">
                    <h3>{m.titulo}</h3>
                    <span className="jg-chip">{m.frecuencia}</span>
                  </div>
                  <p>{m.descripcion}</p>
                  <div className="jg-mision__meta">
                    <span className="jg-chip jg-chip--xp">+{m.recompensa_xp} XP</span>
                    <span className="jg-chip jg-chip--oro">+{m.recompensa_monedas} PJG</span>
                    <span className="jg-chip">Objetivo: {m.objetivo}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="jg-vacio"><strong>No hay misiones activas</strong><p>Cuando el administrador configure misiones, aparecerán aquí.</p></div>
        )}
      </section>
    </div>
  );
}

function Stat({ icon, label, value, color, bg }) {
  return (
    <div className="jg-stat" style={{ "--stat-fg": color, "--stat-bg": bg, "--stat-color": bg }}>
      <div className="jg-stat__icono"><Icon name={icon} /></div>
      <div>
        <div className="jg-stat__etiqueta">{label}</div>
        <div className="jg-stat__valor">{value}</div>
      </div>
    </div>
  );
}
