import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./game/Lucide";

function Flama({ id }) {
  return (
    <svg className={`jg-login__llama jg-login__llama--${id}`} viewBox="0 0 200 260" aria-hidden="true">
      <defs>
        <linearGradient id={`jg-flama-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FF9500" />
          <stop offset="1" stopColor="#C2410C" />
        </linearGradient>
      </defs>
      <path
        d="M100 255c-38-33-66-65-66-115 0-46 32-74 62-58 16 9 24 30 18 52-4 15-18 25-34 22 22 18 46 4 52-18 12 40-4 74-32 117z"
        fill={`url(#jg-flama-${id})`}
      />
    </svg>
  );
}

function describirError(error) {
  const texto = (error?.message || "").toLowerCase();
  if (texto.includes("failed to fetch") || texto.includes("networkerror")) {
    return "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";
  }
  if (texto.includes("incorrect") || error?.status === 401) {
    return "Correo electrónico o contraseña incorrectos.";
  }
  if (error?.status === 429) {
    return "Demasiados intentos. Espera un momento y vuelve a intentarlo.";
  }
  return error?.message || "No se pudo iniciar sesión.";
}

export default function Login({ onLogin, mensaje }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [ayudaRecuperacion, setAyudaRecuperacion] = useState(false);
  const reduce = useReducedMotion();

  const handleSubmit = async (evento) => {
    evento.preventDefault();
    setError("");
    setCargando(true);
    try {
      await onLogin(email, password);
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

      <motion.form
        onSubmit={handleSubmit}
        initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reduce ? 0 : 0.45 }}
        className="jg-login__card"
        aria-labelledby="jg-login-titulo"
      >
        <div className="jg-login__marca">
          <div className="jg-login__logo jg-login__logo--marca">
            <img src="/logo-jorgegas-recortado.jpg" alt="Logotipo JORGEGAS" />
          </div>
          <h1 id="jg-login-titulo" className="jg-login__titulo">Bienvenido a JorgeGas</h1>
          <p className="jg-login__subtitulo">Tu progreso comienza aquí</p>
        </div>

        {mensaje && <p className="jg-aviso jg-login__error">{mensaje}</p>}
        {error && <p className="jg-error jg-login__error" role="alert">{error}</p>}

        <label className="jg-login__campo" htmlFor="jg-email">
          Correo electrónico
          <input
            id="jg-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            placeholder="nombre@jorgegas.cl"
            required
            autoFocus
          />
        </label>

        <label className="jg-login__campo" htmlFor="jg-password">
          Contraseña
          <span className="jg-login__password">
            <input
              id="jg-password"
              type={mostrarPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Tu contraseña"
              required
            />
            <button
              type="button"
              className="jg-btn jg-btn--ghost jg-login__ver"
              onClick={() => setMostrarPassword((v) => !v)}
              aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              title={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              <GameIcon name={mostrarPassword ? "ojooff" : "ojo"} size={16} />
            </button>
          </span>
        </label>

        <div className="jg-login__recuperar">
          <button
            type="button"
            className="jg-login__olvide"
            onClick={() => setAyudaRecuperacion((v) => !v)}
            aria-expanded={ayudaRecuperacion}
            aria-controls="jg-ayuda-recuperacion"
          >
            ¿Olvidaste tu contraseña?
          </button>
          {ayudaRecuperacion && (
            <p id="jg-ayuda-recuperacion" className="jg-login__ayuda" role="status">
              Contacta al administrador del sistema e indícale el correo con el que ingresas
              para solicitar el restablecimiento de tu contraseña.
            </p>
          )}
        </div>

        <button className="jg-btn jg-login__submit" type="submit" disabled={cargando}>
          {cargando ? "Ingresando..." : "Entrar al sistema"}
        </button>

        <p className="jg-login__seguridad">
          <GameIcon name="lock" size={14} /> Acceso seguro · JORGEGAS
        </p>
        <p className="jg-login__pie">¿Problemas para ingresar? Contacta al administrador.</p>
      </motion.form>
    </main>
  );
}
