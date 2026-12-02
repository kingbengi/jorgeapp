import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import RecuperarPassword from "./components/RecuperarPassword";
import "./styles.css";
import "./styles/index.css";

function obtenerResetParams() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const uid = params.get("reset_uid");
  const token = params.get("reset_token");
  return uid && token ? { uid, token } : null;
}

function volverAlLogin() {
  window.history.replaceState({}, "", window.location.pathname);
  window.location.reload();
}

const reset = obtenerResetParams();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {reset ? (
      <RecuperarPassword
        modo="confirmar"
        uid={reset.uid}
        token={reset.token}
        onVolver={volverAlLogin}
      />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
