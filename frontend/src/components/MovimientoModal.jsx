import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { obtenerCategorias, registrarMovimiento } from "../api";
import GameIcon from "./game/Lucide";

const CONFIG = {
  COMPRA: { etiqueta: "Compra", icono: "caja", estado: "LLENO", ayuda: "Entrada de cilindros a bodega." },
  VENTA: {
    etiqueta: "Venta", icono: "carro", estadoFijo: "LLENO", estadoRecFijo: "VACIO", recuperacion: true,
    ayuda: "Entrega llenos. Registra cuántos envases vuelven.",
  },
  MERMA: { etiqueta: "Merma", icono: "alerta", estado: "LLENO", ayuda: "Salida por daño o pérdida. Requiere motivo." },
  DEVOLUCION: { etiqueta: "Devolución", icono: "check", estado: "VACIO", ayuda: "Entrada de cilindros, normalmente vacíos." },
  INTERCAMBIO: {
    etiqueta: "Intercambio", icono: "caja", estadoFijo: "LLENO", estadoRecFijo: "VACIO", recuperacion: true,
    ayuda: "Cambio de llenos por vacíos sin registrar venta.",
  },
  CANJE: {
    etiqueta: "Canje con proveedor", icono: "camion", estado: "LLENO", estadoRec: "VACIO", recuperacion: true,
    ayuda: "Entrega y recepción con cantidades independientes.",
  },
};

function calcularDelta(tipo, estado, cantidad, recuperacion, estadoRec) {
  const delta = { LLENO: 0, VACIO: 0 };
  const cant = Number(cantidad) || 0;
  const rec = Number(recuperacion) || 0;
  if (["COMPRA", "ENTRADA", "DEVOLUCION"].includes(tipo)) delta[estado] += cant;
  else if (["VENTA", "INTERCAMBIO"].includes(tipo)) {
    delta.LLENO -= cant;
    delta.VACIO += rec;
  } else if (tipo === "CANJE") {
    delta[estado] -= cant;
    delta[estadoRec] += rec;
  }
  return delta;
}

const PASOS = [
  { id: 1, etiqueta: "Categoría" },
  { id: 2, etiqueta: "Cantidades" },
  { id: 3, etiqueta: "Confirmar" },
];

export default function MovimientoModal({ tipo, fecha, detalle, onClose, onMovimientoRegistrado }) {
  const config = CONFIG[tipo] || CONFIG.COMPRA;
  const reduce = useReducedMotion();
  const [categorias, setCategorias] = useState([]);
  const [categoria, setCategoria] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [estado, setEstado] = useState(config.estado || "LLENO");
  const [recuperacion, setRecuperacion] = useState(0);
  const [estadoRec, setEstadoRec] = useState(config.estadoRec || "VACIO");
  const [motivo, setMotivo] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    obtenerCategorias()
      .then((data) => setCategorias(data?.results ?? data ?? []))
      .catch(() => setError("No se pudieron cargar las categorías."));
  }, []);

  useEffect(() => {
    setEstado(config.estado || "LLENO");
    setEstadoRec(config.estadoRec || "VACIO");
    setRecuperacion(0);
  }, [tipo]);

  const fila = (detalle?.categorias || []).find((f) => f.categoria === categoria);
  const saldoActual = detalle?.saldos?.[categoria] || {
    LLENO: fila?.final_lleno ?? 0,
    VACIO: fila?.final_vacio ?? 0,
  };
  const estadoFinal = config.estadoFijo ? "LLENO" : estado;
  const estadoRecFinal = config.estadoRecFijo || estadoRec;
  const delta = calcularDelta(tipo, estadoFinal, cantidad, recuperacion, estadoRecFinal);
  const proyectado = {
    LLENO: Number(saldoActual.LLENO || 0) + delta.LLENO,
    VACIO: Number(saldoActual.VACIO || 0) + delta.VACIO,
  };
  const hayNegativo = proyectado.LLENO < 0 || proyectado.VACIO < 0;

  const enviar = async (event) => {
    event.preventDefault();
    setEnviando(true);
    setError(null);
    const payload = {
      fecha, tipo, categoria,
      cantidad: Number(cantidad),
      motivo: tipo === "MERMA" ? motivo : "",
      observaciones,
    };
    if (!config.estadoFijo) payload.estado = estado;
    if (config.recuperacion) {
      payload.recuperacion = Number(recuperacion || 0);
      payload.estado_recuperacion = config.estadoRecFijo || estadoRec;
    }
    try {
      await registrarMovimiento(payload);
      onMovimientoRegistrado();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo registrar el movimiento.");
      setEnviando(false);
    }
  };

  const campo = "block text-xs font-bold text-slate-600";
  const input = "mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F8F9FB] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#FF7900] focus:ring-2 focus:ring-orange-100";

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <motion.form
        onSubmit={enviar}
        initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_rgba(16,24,40,0.16)]"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-[#FF7900]">
            <GameIcon name={config.icono} size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold text-[#20242B]">Registrar {config.etiqueta}</h3>
            <p className="text-xs text-slate-500">{config.ayuda}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <ol className="mt-5 flex gap-2" aria-label="Pasos del registro">
          {PASOS.map((paso) => (
            <li key={paso.id} className="flex flex-1 items-center gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#FF7900] text-[11px] font-black text-white">
                {paso.id}
              </span>
              <span className="hidden text-[11px] font-semibold text-slate-500 sm:block">{paso.etiqueta}</span>
              {paso.id < 3 && <span className="h-px flex-1 bg-slate-200" />}
            </li>
          ))}
        </ol>

        <div className="mt-5 space-y-4">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Paso 1 · Selecciona la categoría</p>
            <label className={campo}>
              Categoría de cilindro
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)} required autoFocus className={input}>
                <option value="">Seleccionar categoría</option>
                {categorias.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Paso 2 · Indica las cantidades</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={campo}>
                Cantidad entregada
                <input type="number" min="1" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))} required className={input} />
                <small className="text-[10px] font-medium text-slate-400">Cilindros que salen o entran.</small>
              </label>
              {!config.estadoFijo && (
                <label className={campo}>
                  Estado
                  <select value={estado} onChange={(e) => setEstado(e.target.value)} className={input}>
                    <option value="LLENO">LLENO</option>
                    <option value="VACIO">VACIO</option>
                  </select>
                </label>
              )}
              {config.recuperacion && (
                <label className={campo}>
                  Recuperación
                  <input
                    type="number" min="0" max={config.estadoRecFijo ? cantidad : undefined}
                    value={recuperacion} onChange={(e) => setRecuperacion(Number(e.target.value))} className={input}
                  />
                  <small className="text-[10px] font-medium text-slate-400">Cantidad que vuelve a bodega.</small>
                </label>
              )}
              {config.recuperacion && !config.estadoRecFijo && (
                <label className={campo}>
                  Estado recibido
                  <select value={estadoRec} onChange={(e) => setEstadoRec(e.target.value)} className={input}>
                    <option value="VACIO">VACIO</option>
                    <option value="LLENO">LLENO</option>
                  </select>
                </label>
              )}
            </div>
            {tipo === "MERMA" && (
              <label className={`${campo} mt-3 block`}>
                Motivo de la merma
                <input type="text" value={motivo} onChange={(e) => setMotivo(e.target.value)} required placeholder="Ej: Daño en carga" className={input} />
              </label>
            )}
          </div>

          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Paso 3 · Confirma el resultado</p>
            <label className={campo}>
              Observaciones <span className="font-normal text-slate-400">(opcional)</span>
              <input type="text" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Detalle para auditoría" className={input} />
            </label>
            <div className={`mt-2 rounded-2xl border p-4 ${hayNegativo ? "border-red-200 bg-red-50" : "border-orange-200 bg-orange-50"}`}>
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Vista previa del saldo</p>
              <div className="mt-2 flex flex-wrap justify-between gap-3 text-sm">
                <span className={proyectado.LLENO < 0 ? "font-bold text-red-600" : "font-bold text-green-700"}>{proyectado.LLENO} llenos</span>
                <span className={proyectado.VACIO < 0 ? "font-bold text-red-600" : "font-bold text-sky-700"}>{proyectado.VACIO} vacíos</span>
                <strong className="tabular-nums text-[#20242B]">{proyectado.LLENO + proyectado.VACIO} total</strong>
              </div>
              {hayNegativo && <p className="mt-2 text-xs font-semibold text-red-700">No se permiten saldos negativos. Ajusta la cantidad antes de guardar.</p>}
            </div>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={enviando || hayNegativo || !categoria}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FF7900] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E56700] disabled:opacity-50"
          >
            <GameIcon name="check" size={16} />
            {enviando ? "Guardando..." : "Guardar movimiento"}
          </button>
        </div>
      </motion.form>
    </div>
  );
}
