import { useCallback, useEffect, useState } from "react";
import { obtenerIntegracionesChatfuel, probarIntegracionChatfuel } from "../api";
import { EmptyState, StatCard } from "../components/game/Basicos";
import { formatearFechaHora } from "../game/config";

const ENDPOINT_FALLBACK = "https://jorgegas.onrender.com/api/pedidos/";

const PLANTILLA_FALLBACK = {
  nombre: "{{name}}",
  telefono: "{{phone}}",
  producto: "{{pedido_formato_kg}}",
  cantidad: "{{pedido_cantidad}}",
  direccion: "{{pedido_direccion}}",
  comuna: "{{pedido_comuna}}",
  medio_pago: "{{pedido_medio_pago}}",
};

const CONEXION_ETIQUETA = {
  conectada: "Conectada",
  sin_verificar: "Sin verificar",
  no_configurada: "No configurada",
  error: "Error",
};

function jsonTexto(valor, fallback = {}) {
  try {
    return JSON.stringify(valor ?? fallback, null, 2);
  } catch {
    return JSON.stringify(fallback, null, 2);
  }
}

async function copiarTexto(texto, onOk, onError) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
    } else {
      const area = document.createElement("textarea");
      area.value = texto;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    onOk?.();
  } catch {
    onError?.();
  }
}

export default function PanelIntegraciones() {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [probando, setProbando] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const info = await obtenerIntegracionesChatfuel();
      setDatos(info);
    } catch (err) {
      setError(err.message || "No se pudo cargar el estado de la integración.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const probar = async () => {
    setProbando(true);
    setError(null);
    try {
      const resultado = await probarIntegracionChatfuel();
      setAviso(resultado?.detail || "Prueba interna verificada. No se creó ningún pedido.");
      await cargar();
    } catch (err) {
      setError(err.message || "No se pudo comprobar la integración.");
      await cargar();
    } finally {
      setProbando(false);
    }
  };

  const endpoint = datos?.endpoint || datos?.endpoint_produccion || datos?.url || ENDPOINT_FALLBACK;
  const metodo = datos?.metodo || datos?.http_method || "POST";
  const encabezados = datos?.encabezados || datos?.headers || [
    "Authorization: Bearer <CHATFUEL_API_KEY>",
    "Content-Type: application/json",
  ];
  const plantilla = datos?.plantilla_json || datos?.json_template || PLANTILLA_FALLBACK;
  const jsonPlantilla = datos?.json && typeof datos.json === "string" ? datos.json : jsonTexto(plantilla, PLANTILLA_FALLBACK);
  const conexion = datos?.conexion || datos?.estado_conexion || (datos?.clave_configurada ? "sin_verificar" : "no_configurada");
  const conexionEtiqueta = CONEXION_ETIQUETA[conexion] || conexion;
  const conexionClase =
    conexion === "conectada"
      ? "border-[var(--exito)]/50 bg-[var(--exito)]/10 text-[var(--exito)]"
      : conexion === "error"
        ? "border-[var(--peligro)]/50 bg-[var(--peligro)]/10 text-[var(--peligro)]"
        : conexion === "no_configurada"
          ? "border-[var(--peligro)]/50 bg-[var(--peligro)]/10 text-[var(--peligro)]"
          : "border-[var(--alerta)]/50 bg-[var(--alerta)]/10 text-[var(--alerta)]";
  const erroresRecientes = datos?.errores_recientes || [];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-2.5 text-[var(--naranja-brillo)]">⚙️</div>
          <div>
            <h2 className="text-lg font-bold leading-tight">Integraciones</h2>
            <p className="text-[var(--texto-suave)] text-sm">Conexiones con sistemas externos de JorgeGas.</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm text-[var(--peligro)]" role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <div className="rounded-xl border border-[var(--exito)]/40 bg-[var(--exito)]/10 px-4 py-3 text-sm text-[var(--exito)]" role="status">
          {aviso}
        </div>
      )}

      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-bold">Chatfuel</h3>
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${conexionClase}`}>
                {conexionEtiqueta}
              </span>
            </div>
            <p className="text-xs text-[var(--texto-suave)] mt-1">
              Pedidos de WhatsApp recibidos automáticamente por el bloque HTTP de Chatfuel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={cargar} disabled={cargando} className="rounded-xl border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60">
              Actualizar
            </button>
            <button type="button" onClick={probar} disabled={probando} className="rounded-xl border border-[var(--borde)] bg-[var(--naranja-brillo)] px-3 py-1.5 text-xs font-semibold disabled:opacity-60">
              {probando ? "Comprobando..." : "Comprobar funcionamiento"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icono="reloj" etiqueta="Última solicitud" valor={datos?.ultima_solicitud ? formatearFechaHora(datos.ultima_solicitud) : "—"} />
          <StatCard icono="check" etiqueta="Solicitudes exitosas" valor={datos?.solicitudes_exitosas ?? 0} />
          <StatCard icono="alerta" etiqueta="Solicitudes fallidas" valor={datos?.solicitudes_fallidas ?? 0} />
          <StatCard icono="escudo" etiqueta="Clave en servidor" valor={datos?.clave_configurada ? "Configurada" : "No configurada"} />
        </div>

        {/* Endpoint + método + encabezados */}
        <div className="rounded-xl border border-[var(--borde)] bg-[var(--fondo)] p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--texto-suave)]">URL del endpoint</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-lg border border-[var(--borde)] bg-[var(--tarjeta)] px-3 py-2 text-xs">{endpoint}</code>
              <button
                type="button"
                onClick={() => copiarTexto(endpoint, () => setAviso("URL copiada."), () => setError("No se pudo copiar la URL."))}
                className="rounded-lg border border-[var(--borde)] px-3 py-2 text-xs font-semibold hover:border-[var(--naranja-brillo)]"
              >
                Copiar URL
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <span><strong className="text-[var(--texto-suave)]">Método HTTP:</strong> <code>{metodo}</code></span>
            <span className="text-[var(--texto-suave)]">Producción: <code>https://jorgegas.onrender.com/api/pedidos/</code></span>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--texto-suave)]">Encabezados requeridos</p>
            <ul className="mt-1 space-y-1">
              {encabezados.map((h, i) => (
                <li key={i} className="rounded-lg border border-[var(--borde)] bg-[var(--tarjeta)] px-3 py-1.5 text-xs"><code>{h}</code></li>
              ))}
            </ul>
            <p className="mt-1 text-[11px] text-[var(--texto-suave)]">
              Reemplaza <code>&lt;CHATFUEL_API_KEY&gt;</code> por el valor secreto definido en las variables de entorno del servidor. La clave nunca se muestra aquí.
            </p>
          </div>
        </div>

        {/* JSON */}
        <div className="rounded-xl border border-[var(--borde)] bg-[var(--fondo)] p-4">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--texto-suave)]">Plantilla JSON para copiar</p>
            <button
              type="button"
              onClick={() => copiarTexto(jsonPlantilla, () => setAviso("JSON copiado."), () => setError("No se pudo copiar el JSON."))}
              className="rounded-lg border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)]"
            >
              Copiar JSON
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[var(--borde)] bg-[var(--tarjeta)] p-3 text-xs leading-relaxed"><code>{jsonPlantilla}</code></pre>
        </div>

        {/* Errores recientes */}
        <div>
          <h4 className="font-bold text-sm mb-2">Registro de errores</h4>
          {erroresRecientes.length === 0 ? (
            <EmptyState icono="check" titulo="Sin errores recientes" mensaje="No se registran fallos, o la integración aún no recibió solicitudes." />
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto">
              {erroresRecientes.map((e, i) => (
                <li key={e.id ?? i} className="rounded-xl border border-[var(--borde)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--peligro)]">{e.tipo || "error"}{e.status_code ? ` · ${e.status_code}` : ""}</span>
                    <span className="text-[var(--texto-suave)]">{e.creado_en ? formatearFechaHora(e.creado_en) : "—"}</span>
                  </div>
                  <p className="mt-1 text-[var(--texto-suave)] break-words">{e.mensaje || "Error sin detalle."}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-[var(--texto-suave)]">
            Los errores se registran saneados: nunca incluyen clave API, teléfonos, correos, direcciones ni el contenido del pedido.
          </p>
        </div>
      </div>

      {cargando && <p className="text-sm text-[var(--texto-suave)]">Cargando integraciones...</p>}
    </div>
  );
}
