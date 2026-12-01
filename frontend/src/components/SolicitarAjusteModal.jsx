import { useState } from "react";
import { solicitarAjuste } from "../api";

export default function SolicitarAjusteModal({ movimiento, onClose, onSolicitado }) {
  const [motivo, setMotivo] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (evento) => {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    const cambios = cantidad === "" ? { observaciones: motivo } : { cantidad: Number(cantidad) };
    try {
      await solicitarAjuste(movimiento.id, cambios, motivo);
      onSolicitado();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo enviar la solicitud.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={enviar}>
        <h3>Solicitar ajuste #{movimiento.id}</h3>
        <p className="nota">La solicitud no modifica el histórico; un administrador debe revisarla.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <label>
          Motivo
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
        </label>
        <label>
          Cantidad sugerida (opcional)
          <input
            type="number"
            min="1"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            placeholder="Dejar vacío si solo se requiere revisión"
          />
        </label>
        <div className="acciones">
          <button type="button" className="btn secundario" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn" type="submit" disabled={enviando}>
            {enviando ? "Enviando..." : "Enviar solicitud"}
          </button>
        </div>
      </form>
    </div>
  );
}
