import { useState } from "react";
import { registrarAsistencia } from "../api";
import Icon from "../components/game/Icon";
import { fechaLocalISO } from "../game/config";

const ESTADOS = [
  { valor: "PRESENTE", etiqueta: "Presente" },
  { valor: "JUSTIFICADO", etiqueta: "Justificado" },
  { valor: "AUSENTE", etiqueta: "Ausente" },
];

export default function AsistenciaDiaria({ onGuardado }) {
  const [estado, setEstado] = useState("PRESENTE");
  const [observaciones, setObservaciones] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState(null);

  const guardar = async (evento) => {
    evento.preventDefault();
    setGuardando(true);
    setMensaje(null);
    try {
      await registrarAsistencia({
        fecha: fechaLocalISO(),
        estado,
        observaciones: observaciones.trim(),
      });
      setMensaje("Asistencia registrada. La misión diaria ya quedó acreditada.");
      await onGuardado?.();
    } catch (error) {
      setMensaje({ error: true, texto: error.message || "No se pudo registrar la asistencia." });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="jg-card jg-panel">
      <div className="jg-panel__head">
        <div>
          <h2>Asistencia diaria</h2>
          <span className="jg-panel__sub">
            Registra tu jornada de hoy para completar la misión “Reporta tu asistencia diaria”.
          </span>
        </div>
        <span className="jg-chip jg-chip--exito">
          <Icon name="check" size={14} /> Misión del día
        </span>
      </div>

      {mensaje && (
        <p
          className="jg-aviso"
          style={{
            marginBottom: 16,
            borderColor: mensaje.error ? "rgba(239,68,68,.35)" : "rgba(34,197,94,.35)",
          }}
        >
          {mensaje.error ? mensaje.texto : mensaje}
        </p>
      )}

      <form onSubmit={guardar} className="jg-grid" style={{ gap: 16 }}>
        <div className="jg-field">
          <span>Estado</span>
          <div className="jg-row" style={{ gap: 8, flexWrap: "wrap" }}>
            {ESTADOS.map((opcion) => (
              <button
                key={opcion.valor}
                type="button"
                className={`jg-chip${estado === opcion.valor ? " jg-chip--oro" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => setEstado(opcion.valor)}
              >
                {opcion.etiqueta}
              </button>
            ))}
          </div>
        </div>
        <label className="jg-field">
          <span>Observaciones (opcional)</span>
          <input
            className="jg-input"
            value={observaciones}
            onChange={(evento) => setObservaciones(evento.target.value)}
            placeholder="Ej: Jornada normal en bodega"
          />
        </label>
        <div className="jg-row" style={{ justifyContent: "flex-end" }}>
          <button type="submit" className="jg-btn" disabled={guardando}>
            <Icon name="check" size={15} />
            {guardando ? "Registrando..." : "Registrar asistencia"}
          </button>
        </div>
      </form>
    </section>
  );
}
