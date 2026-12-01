import { useState } from "react";
import GameSidebar from "./GameSidebar";
import Icon from "./Icon";
import NotificationCenter from "./NotificationCenter";
import { iniciales } from "../../game/config";

export default function GameLayout({
  usuario,
  perfil,
  modulos,
  activo,
  onNavegar,
  onLogout,
  tema,
  onCambiarTema,
  eventos = [],
  insignias = [],
  titulo,
  descripcion,
  children,
}) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [notifAbierta, setNotifAbierta] = useState(false);

  const bottom = ["dashboard", "misiones", "inventario", "perfil"];

  return (
    <div className="jg-shell">
      <GameSidebar
        modulos={modulos}
        activo={activo}
        onNavegar={onNavegar}
        abierto={menuAbierto}
        onCerrar={() => setMenuAbierto(false)}
        usuario={usuario}
        perfil={perfil}
        alertas={eventos.length}
      />
      <div
        className={`jg-overlay${menuAbierto ? " visible" : ""}`}
        onClick={() => setMenuAbierto(false)}
        aria-hidden="true"
      />

      <div className="jg-main">
        <header className="jg-topbar">
          <div className="jg-row" style={{ gap: 10 }}>
            <button
              type="button"
              className="jg-icon-btn jg-menu-movil"
              aria-label="Abrir menú de navegación"
              onClick={() => setMenuAbierto(true)}
            >
              <Icon name="menu" size={20} />
            </button>
            <div className="jg-topbar__ruta">
              <strong>{titulo}</strong>
              <small>{descripcion}</small>
            </div>
          </div>

          <div className="jg-topbar__acciones">
            <button
              type="button"
              className="jg-icon-btn"
              onClick={onCambiarTema}
              aria-label={tema === "light" ? "Activar modo oscuro" : "Activar modo claro"}
              title={tema === "light" ? "Modo oscuro" : "Modo claro"}
            >
              <Icon name={tema === "light" ? "luna" : "sol"} size={18} />
            </button>
            <NotificationCenter
              eventos={eventos}
              insignias={insignias}
              abierto={notifAbierta}
              onToggle={() => setNotifAbierta((v) => !v)}
              onClose={() => setNotifAbierta(false)}
            />
            <div className="jg-user-chip" title={usuario?.email || ""}>
              <span className="jg-avatar jg-avatar--sm">{iniciales(usuario?.nombre || "JG")}</span>
              <span>
                <strong>{usuario?.nombre?.split(" ")[0] || "Usuario"}</strong>
                <small>Nivel {perfil?.nivel || 1}</small>
              </span>
            </div>
            <button type="button" className="jg-icon-btn" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión">
              <Icon name="salir" size={18} />
            </button>
          </div>
        </header>

        <main className="jg-content">{children}</main>
      </div>

      <nav className="jg-bottom-nav" aria-label="Navegación rápida">
        {bottom.map((id) => {
          const modulo = modulos.find((m) => m.id === id);
          if (!modulo) return null;
          return (
            <button
              key={id}
              type="button"
              className={activo === id ? "activo" : ""}
              aria-current={activo === id ? "page" : undefined}
              onClick={() => onNavegar(id)}
            >
              <Icon name={modulo.icono} size={19} />
              <span>{modulo.etiqueta.split(" ")[0]}</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setMenuAbierto(true)}>
          <Icon name="menu" size={19} />
          <span>Más</span>
        </button>
      </nav>
    </div>
  );
}
