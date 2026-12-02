import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { confirmarResetPassword, solicitarResetPassword } from "../api";
import GameIcon from "./game/Lucide";
import Flama from "./Flama";

function describirError(error) {
  const texto = (error?.message || "").toLowerCase();
  if (texto.includes("failed to fetch") || texto.includes("networkerror")) {
    return "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";
  }
  if (error?.status === 429) {
    return "Demasiadas solicitudes. Espera un momento y vuelve a intentarlo.";
  }
  return error?.message || "No se pudo completar la operación.";
}

export default function RecuperarPassword({
  modo = "solicitar",
  uid = "",
  token = "",
  onVolver,
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [listo, setListo] = useState(false);
  const reduce = useReducedMotion();
  const esConfirmacion = modo === "confirmar";

  const handleSubmit = async (evento) => {
    evento.preventDefault();
    setError("");

    if (esConfirmacion) {
      if (password.length < 8) {
        setError("La contraseña debe tener al menos 8 caracteres.");
        return;
      }
      if (password !== confirmacion) {
        setError("Las contraseñas no coinciden.");
        return;
      }
    }

    setCargando(true);
    try {
      if (esConfirmacion) {
        await confirmarResetPassword(uid, token, password);
        setListo(true);
      } else {
        await solicitarResetPassword(email.trim());
        setEnviado(true);
      }
    } catch (err) {
      setError(describirError(err));
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="jg-login" data-theme="dark">
      <Flama id="tl" />
      <Flama id="br" />

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reduce ? 0 : 0.45 }}
        className="jg-login__card"
        aria-labelledby="jg-recuperar-titulo"
      >
        <div className="jg-login__marca">
          <div className="jg-login__logo jg-login__logo--marca">
            <img src="/logo-jorgegas-recortado.jpg" alt="Logotipo JORGEGAS" />
          </div>
          <h1 id="jg-recuperar-titulo" className="jg-login__titulo">
            {esConfirmacion ? "Nueva contraseña" : "Recuperar contraseña"}
          </h1>
          <p className="jg-login__subtitulo">
            {esConfirmacion
              ? "Crea una contraseña nueva para tu cuenta"
              : "Te enviaremos un enlace para restablecerla"}
          </p>
        </div>

        {listo && (
          <>
            <p className="jg-login__exito" role="status">
              <GameIcon name="lock" size={16} />
              Contraseña actualizada correctamente. Ya puedes iniciar sesión.
            </p>
            <button className="jg-btn jg-login__submit" type="button" onClick={onVolver}>
              Ir a iniciar sesión
            </button>
          </>
        )}

        {enviado && (
          <>
            <p className="jg-login__exito" role="status">
              Si el correo <strong>{email}</strong> está registrado, recibirás un
              enlace para crear una nueva contraseña. Revisa también la carpeta de spam.
            </p>
            <p className="jg-login__nota">
              El enlace es válido durante 60 minutos y solo puede usarse una vez.
            </p>
            <button className="jg-btn jg-login__submit" type="button" onClick={onVolver}>
              Volver al inicio de sesión
            </button>
            <button
              className="jg-login__volver"
              type="button"
              onClick={() => {
                setEnviado(false);
                setError("");
              }}
            >
              Enviar de nuevo
            </button>
          </>
        )}

        {!listo && !enviado && (
          <>
            <form onSubmit={handleSubmit} className="jg-login__form">
              {error && (
                <p className="jg-error jg-login__error" role="alert">
                  {error}
                </p>
              )}

              {esConfirmacion ? (
                <>
                  <label className="jg-login__campo" htmlFor="jg-nueva-password">
                    Contraseña nueva
                    <span className="jg-login__password">
                      <input
                        id="jg-nueva-password"
                        type={mostrar ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Mínimo 8 caracteres"
                        minLength={8}
                        required
                        autoFocus
                      />
                      <button
                        type="button"
                        className="jg-btn jg-btn--ghost jg-login__ver"
                        onClick={() => setMostrar((v) => !v)}
                        aria-label={mostrar ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                        title={mostrar ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                      >
                        <GameIcon name={mostrar ? "ojooff" : "ojo"} size={16} />
                      </button>
                    </span>
                  </label>

                  <label className="jg-login__campo" htmlFor="jg-confirmar-password">
                    Repite la contraseña
                    <input
                      id="jg-confirmar-password"
                      type={mostrar ? "text" : "password"}
                      value={confirmacion}
                      onChange={(e) => setConfirmacion(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Repite la contraseña"
                      minLength={8}
                      required
                    />
                  </label>
                </>
              ) : (
                <label className="jg-login__campo" htmlFor="jg-recuperar-email">
                  Correo electrónico
                  <input
                    id="jg-recuperar-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="nombre@jorgegas.cl"
                    required
                    autoFocus
                  />
                </label>
              )}

              <button className="jg-btn jg-login__submit" type="submit" disabled={cargando}>
                {cargando
                  ? "Procesando..."
                  : esConfirmacion
                    ? "Guardar contraseña"
                    : "Enviar enlace"}
              </button>
            </form>

            <button type="button" className="jg-login__volver" onClick={onVolver}>
              Volver al inicio de sesión
            </button>
          </>
        )}

        <p className="jg-login__seguridad">
          <GameIcon name="lock" size={14} /> Acceso seguro · JORGEGAS
        </p>
      </motion.div>
    </main>
  );
}
