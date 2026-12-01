import { useState } from "react";
import { cambiarPassword, clearSesion } from "../api";

export default function CambiarPasswordModal({ onCambio }) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (evento) => {
    evento.preventDefault();
    setError(null);
    if (nueva !== confirmacion) {
      setError("Las contraseñas nuevas no coinciden.");
      return;
    }
    setEnviando(true);
    try {
      await cambiarPassword(actual, nueva);
      clearSesion();
      onCambio();
    } catch (err) {
      setError(err.message || "No se pudo actualizar la contraseña.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={enviar}>
        <h3>Cambio obligatorio de contraseña</h3>
        <p className="nota">
          Estás usando una contraseña temporal. Definí una contraseña definitiva para continuar.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <label>
          Contraseña temporal
          <input
            type="password"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          Nueva contraseña
          <input
            type="password"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <label>
          Repetir nueva contraseña
          <input
            type="password"
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        <div className="acciones">
          <button className="btn" type="submit" disabled={enviando}>
            {enviando ? "Actualizando..." : "Actualizar contraseña"}
          </button>
        </div>
      </form>
    </div>
  );
}
