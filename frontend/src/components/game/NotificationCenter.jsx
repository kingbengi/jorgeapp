import Icon from "./Icon";
import { eventosRecientes, formatearFechaHora } from "../../game/config";

const ETIQUETAS = {
  XP_OTORGADO: ["Experiencia recibida", "xp"],
  MOVIMIENTO_REGISTRADO: ["Movimiento validado", "check"],
  MISSION_COMPLETADA: ["Misión completada", "objetivo"],
  BADGE_OTORGADO: ["Insignia desbloqueada", "medalla"],
  CAPACITACION: ["Capacitación completada", "libro"],
};

export function ListaActividad({ eventos = [], insignias = [], limite = 6 }) {
  const items = eventosRecientes(eventos, limite);
  if (items.length === 0) {
    return <p className="jg-muted" style={{ fontSize: "0.82rem" }}>Todavía no hay actividad registrada.</p>;
  }
  return (
    <ul className="jg-lista">
      {items.map((evento) => {
        const [etiqueta, icono] = ETIQUETAS[evento.tipo] || ["Evento registrado", "chispa"];
        const insignia = evento.origen_tipo === "INSIGNIA"
          ? insignias.find((i) => Number(i.insignia?.id) === Number(evento.origen_id))
          : null;
        return (
          <li key={evento.id}>
            <span className="jg-row" style={{ gap: 8 }}>
              <Icon name={icono} size={16} />
              <span>
                <strong>{insignia?.insignia?.titulo || etiqueta}</strong>
                <small style={{ display: "block" }}>
                  {formatearFechaHora(evento.fecha)}{evento.puntos ? ` · +${evento.puntos} XP` : ""}
                </small>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function NotificationCenter({ eventos = [], insignias = [], abierto, onToggle, onClose }) {
  const cantidad = Math.min(eventos.length, 9);
  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="jg-icon-btn"
        onClick={onToggle}
        aria-label={`Notificaciones${cantidad ? `, ${cantidad} eventos` : ""}`}
        aria-expanded={Boolean(abierto)}
      >
        <Icon name="campana" size={19} />
        {cantidad > 0 && <span className="jg-icon-btn__punto" />}
      </button>
      {abierto && (
        <div className="jg-popover" role="dialog" aria-label="Centro de notificaciones">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <h3>Actividad reciente</h3>
            <button className="jg-chip" onClick={onClose} style={{ cursor: "pointer" }}>Cerrar</button>
          </div>
          <ListaActividad eventos={eventos} insignias={insignias} />
        </div>
      )}
    </div>
  );
}
