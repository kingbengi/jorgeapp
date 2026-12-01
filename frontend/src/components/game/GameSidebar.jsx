import Icon from "./Icon";
import { API_ORIGIN } from "../../api";
import { GRUPOS, iniciales, rangoVisual } from "../../game/config";

export default function GameSidebar({ modulos, activo, onNavegar, abierto, onCerrar, usuario, perfil, alertas = 0 }) {
  const rango = rangoVisual(perfil?.nivel, perfil?.rango);
  const fotoRaw = usuario?.foto || perfil?.foto || "";
  const foto = fotoRaw ? (fotoRaw.startsWith("http") ? fotoRaw : `${API_ORIGIN}${fotoRaw.startsWith("/") ? "" : "/"}${fotoRaw}`) : "";
  return (
    <aside className={`jg-sidebar${abierto ? " abierto" : ""}`} aria-label="Navegación principal">
      <div className="jg-sidebar__marca">
        <span className="jg-logo">JG</span>
        <span>
          <span className="jg-sidebar__nombre">JORGEGAS</span>
          <span className="jg-sidebar__lema" style={{ display: "block" }}>Gestión en modo juego</span>
        </span>
      </div>

      {GRUPOS.map((grupo) => {
        const items = modulos.filter((modulo) => modulo.grupo === grupo);
        if (!items.length) return null;
        return (
          <nav key={grupo} className="jg-sidebar__grupo" aria-label={grupo}>
            <p className="jg-sidebar__titulo">{grupo}</p>
            {items.map((modulo) => {
              const pendiente = modulo.estado === "pendiente";
              return (
                <button
                  key={modulo.id}
                  type="button"
                  className={[
                    "jg-nav-item",
                    activo === modulo.id ? "activo" : "",
                    pendiente ? "pendiente" : "",
                  ].filter(Boolean).join(" ")}
                  disabled={pendiente}
                  aria-current={activo === modulo.id ? "page" : undefined}
                  title={pendiente ? "Módulo pendiente: sin funcionalidad disponible en el sistema" : modulo.etiqueta}
                  onClick={() => { onNavegar(modulo.id); onCerrar(); }}
                >
                  <span className="jg-nav-item__icono"><Icon name={modulo.icono} size={19} /></span>
                  <span className="jg-nav-item__etiqueta">{modulo.etiqueta}</span>
                  {pendiente ? (
                    <span className="jg-nav-item__pin">PRONTO</span>
                  ) : (
                    modulo.id === "notificaciones" && alertas > 0 && <span className="jg-nav-item__alerta" />
                  )}
                </button>
              );
            })}
          </nav>
        );
      })}

      <div className="jg-sidebar__pie">
        <div className="jg-row" style={{ gap: 8 }}>
          <span className="jg-avatar jg-avatar--sm" style={{ background: `linear-gradient(135deg, ${rango.color}, #c2410c)` }}>
            {foto ? <img src={foto} alt="" /> : iniciales(usuario?.nombre || "JG")}
          </span>
          <span>
            <strong style={{ fontSize: "0.78rem", display: "block" }}>{usuario?.nombre || "Trabajador"}</strong>
            <span className="jg-muted" style={{ fontSize: "0.68rem" }}>{rango.nombre} · Nivel {perfil?.nivel || 1}</span>
          </span>
        </div>
        <p style={{ marginTop: 10, fontSize: "0.65rem" }}>© {new Date().getFullYear()} JORGEGAS · Uso interno</p>
      </div>
    </aside>
  );
}
