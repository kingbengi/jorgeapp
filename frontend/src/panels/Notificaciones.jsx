import Icon from "../components/game/Icon";
import { EmptyState } from "../components/game/Basicos";
import { ListaActividad } from "../components/game/NotificationCenter";
import { formatearFechaHora } from "../game/config";

export default function Notificaciones({ datos }) {
  const eventos = datos.eventos || [];
  const conseguidas = datos.insigniasConseguidas || [];
  return (
    <>
      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Centro de notificaciones</h2>
            <span className="jg-panel__sub">Eventos reales de tu actividad</span>
          </div>
          <span className="jg-chip"><Icon name="campana" size={13} /> {eventos.length} eventos</span>
        </div>
        {eventos.length ? (
          <ListaActividad eventos={eventos} insignias={conseguidas} limite={20} />
        ) : (
          <EmptyState icono="campana" titulo="Sin notificaciones" mensaje="Todavía no se han registrado eventos para tu cuenta." />
        )}
      </section>

      {conseguidas.length > 0 && (
        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Insignias desbloqueadas</h2></div>
          <ul className="jg-lista">
            {conseguidas.map((c) => (
              <li key={c.id}>
                <span className="jg-row"><Icon name="medalla" size={16} /> <strong>{c.insignia?.titulo}</strong></span>
                <small>{formatearFechaHora(c.fecha_concesion)} · {c.motivo}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="jg-nota-legal">
        Las notificaciones se construyen a partir de eventos y concesiones reales. No hay sistema de
        envío push configurado en la versión actual.
      </p>
    </>
  );
}
