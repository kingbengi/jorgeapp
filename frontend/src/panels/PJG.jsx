import Icon from "../components/game/Icon";
import { EmptyState, LoadingSkeleton, PJGWallet, StatCard } from "../components/game/Basicos";
import { ListaActividad } from "../components/game/NotificationCenter";
import { eventosRecientes, formatearFechaHora } from "../game/config";

export default function PJG({ datos, cargando, error }) {
  if (cargando) return <LoadingSkeleton lineas={4} />;
  if (error) return <EmptyState icono="alerta" titulo="No se pudo cargar la billetera" mensaje={error} />;

  const perfil = datos.perfil || {};
  const eventos = datos.eventos || [];
  const recompensas = eventos.filter(
    (e) => ["XP_OTORGADO", "MISSION_COMPLETADA", "BADGE_OTORGADO"].includes(e.tipo)
  );
  const pjgEstimado = recompensas
    .filter((e) => e.origen_tipo === "MISION" || e.origen_tipo === "CAPACITACION")
    .length;

  return (
    <>
      <div className="jg-card jg-card--glow jg-anim-entrar">
        <div className="jg-dos-columnas">
          <div>
            <p className="jg-section-title">Billetera personal</p>
            <PJGWallet saldo={perfil.monedas_gas_coin || 0} etiqueta="Saldo disponible PJG" />
            <p className="jg-muted" style={{ fontSize: "0.78rem", marginTop: 12 }}>
              El saldo lo calcula y valida el sistema central. Cada movimiento, misión o capacitación
              otorga recompensas una sola vez según las reglas existentes.
            </p>
          </div>
          <div className="jg-grid jg-grid--stats">
            <StatCard icono="chispa" etiqueta="Eventos de recompensa" valor={recompensas.length} nota="Registrados en tu historial" color="rgba(255,193,7,.2)" fondo="rgba(255,193,7,.12)" textoColor="#FFC107" />
            <StatCard icono="objetivo" etiqueta="Misiones" valor={pjgEstimado} nota="Origen de recompensas" color="rgba(34,197,94,.2)" fondo="rgba(34,197,94,.12)" textoColor="#22C55E" />
          </div>
        </div>
      </div>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Actividad de recompensas</h2><span className="jg-panel__sub">Eventos verificados</span></div>
          {recompensas.length ? (
            <ul className="jg-lista">
              {eventosRecientes(recompensas, 8).map((evento) => (
                <li key={evento.id}>
                  <span className="jg-row"><Icon name={evento.tipo === "BADGE_OTORGADO" ? "medalla" : "chispa"} size={16} /> {evento.tipo.replaceAll("_", " ").toLowerCase()}</span>
                  <small>{formatearFechaHora(evento.fecha)}{evento.puntos ? ` · +${evento.puntos} XP` : ""}</small>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="moneda" titulo="Sin recompensas registradas" mensaje="Completa operaciones verificadas para acumular puntos." />
          )}
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Canjes y beneficios</h2></div>
          <EmptyState
            icono="tienda"
            titulo="Tienda PJG pendiente"
            mensaje="El sistema actual no dispone de catálogo de beneficios, registro de transacciones de PJG ni inventario cosmético. No se han creado datos de ejemplo. La billetera muestra únicamente el saldo real del backend."
          />
          <div style={{ marginTop: 12 }}><ListaActividad eventos={eventos} insignias={datos.insigniasConseguidas} limite={3} /></div>
        </section>
      </div>
    </>
  );
}
