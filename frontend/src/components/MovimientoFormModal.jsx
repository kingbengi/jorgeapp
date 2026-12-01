import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  actualizarMovimiento,
  listarBodegas,
  obtenerCategorias,
  registrarMovimiento,
} from "../api";
import GameIcon from "./game/Lucide";
import { fechaLocalISO } from "../game/config";

const TIPOS = [
  { valor: "COMPRA", etiqueta: "Compra" },
  { valor: "VENTA", etiqueta: "Venta" },
  { valor: "MERMA", etiqueta: "Merma" },
  { valor: "ENTRADA", etiqueta: "Entrada" },
  { valor: "SALIDA", etiqueta: "Salida" },
  { valor: "DEVOLUCION", etiqueta: "Devolución" },
  { valor: "INTERCAMBIO", etiqueta: "Intercambio" },
  { valor: "CANJE", etiqueta: "Canje proveedor" },
];

const CONFIG = {
  COMPRA: { estado: "LLENO", recuperacion: false },
  VENTA: { estadoFijo: "LLENO", recuperacion: true, estadoRecFijo: "VACIO" },
  MERMA: { estado: "LLENO", recuperacion: false, motivoObligatorio: true },
  ENTRADA: { estado: "LLENO", recuperacion: false },
  SALIDA: { estado: "LLENO", recuperacion: false },
  DEVOLUCION: { estado: "VACIO", recuperacion: false },
  INTERCAMBIO: { estadoFijo: "LLENO", recuperacion: true, estadoRecFijo: "VACIO" },
  CANJE: { estado: "LLENO", recuperacion: true, estadoRec: "VACIO" },
};

const campo = "block text-xs font-bold text-slate-600";
const input = "mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F8F9FB] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#FF7900] focus:ring-2 focus:ring-orange-100";

export default function MovimientoFormModal({
  movimiento = null,
  fecha,
  bodegas = [],
  onClose,
  onGuardado,
}) {
  const reduce = useReducedMotion();
  const editando = Boolean(movimiento?.id);
  const config = CONFIG[movimiento?.tipo] || CONFIG.COMPRA;

  const [tipo, setTipo] = useState(movimiento?.tipo || "COMPRA");
  const [fechaMov, setFechaMov] = useState(movimiento?.fecha || fecha || fechaLocalISO());
  const [categoria, setCategoria] = useState(movimiento?.categoria_slug || "");
  const [bodega, setBodega] = useState(movimiento?.bodega ? String(movimiento.bodega) : "");
  const [cantidad, setCantidad] = useState(movimiento?.cantidad ?? 1);
  const [estado, setEstado] = useState(movimiento?.estado || config.estado || "LLENO");
  const [recuperacion, setRecuperacion] = useState(movimiento?.recuperacion ?? 0);
  const [estadoRec, setEstadoRec] = useState(
    movimiento?.estado_recuperacion || config.estadoRec || "VACIO"
  );
  const [motivo, setMotivo] = useState(movimiento?.motivo || "");
  const [observaciones, setObservaciones] = useState(movimiento?.observaciones || "");
  const [categorias, setCategorias] = useState([]);
  const [bodegasDisponibles, setBodegasDisponibles] = useState(bodegas);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const configActual = CONFIG[tipo] || CONFIG.COMPRA;

  useEffect(() => {
    let activo = true;
    obtenerCategorias()
      .then((data) => {
        if (activo) setCategorias(data?.results ?? data ?? []);
      })
      .catch((err) => {
        if (activo) setError(err?.message || "No se pudieron cargar las categorías.");
      });
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    if (bodegas.length) {
      setBodegasDisponibles(bodegas);
      return undefined;
    }
    let activo = true;
    listarBodegas()
      .then((data) => {
        if (activo) setBodegasDisponibles(data?.results ?? data ?? []);
      })
      .catch(() => {});
    return () => { activo = false; };
  }, [bodegas]);

  const cambiarTipo = (nuevoTipo) => {
    const siguiente = CONFIG[nuevoTipo] || CONFIG.COMPRA;
    setTipo(nuevoTipo);
    setEstado(siguiente.estadoFijo || siguiente.estado || "LLENO");
    setEstadoRec(siguiente.estadoRecFijo || siguiente.estadoRec || "VACIO");
    setRecuperacion(0);
    setError(null);
  };

  const validacion = useMemo(() => {
    if (!categoria) return "Selecciona una categoría de cilindro.";
    if (!Number(cantidad) || Number(cantidad) < 1) return "La cantidad debe ser mayor a cero.";
    if (configActual.motivoObligatorio && !motivo.trim()) {
      return "El motivo de la merma es obligatorio.";
    }
    if (
      configActual.recuperacion &&
      Number(recuperacion) > Number(cantidad)
    ) {
      return "No se pueden recuperar más cilindros que los entregados.";
    }
    return null;
  }, [categoria, cantidad, configActual.motivoObligatorio, configActual.recuperacion, motivo, recuperacion]);

  const enviar = async (event) => {
    event.preventDefault();
    if (validacion) {
      setError(validacion);
      return;
    }
    setEnviando(true);
    setError(null);

    const payload = {
      fecha: fechaMov,
      tipo,
      categoria,
      cantidad: Number(cantidad),
      estado: configActual.estadoFijo || estado,
      motivo: motivo || "",
      observaciones: observaciones || "",
    };
    if (configActual.recuperacion) {
      payload.recuperacion = Number(recuperacion || 0);
      payload.estado_recuperacion = configActual.estadoRecFijo || estadoRec;
    } else {
      payload.recuperacion = 0;
      payload.estado_recuperacion = configActual.estadoRecFijo || estadoRec;
    }
    if (bodega === "") {
      payload.bodega = editando ? "" : null;
    } else {
      payload.bodega = Number(bodega);
    }

    try {
      if (editando) {
        await actualizarMovimiento(movimiento.id, payload);
      } else {
        await registrarMovimiento(payload);
      }
      onGuardado?.();
      onClose?.();
    } catch (err) {
      setError(err.message || "No se pudo guardar el movimiento.");
      setEnviando(false);
    }
  };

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
            <GameIcon name={editando ? "lapiz" : "caja"} size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold text-[#20242B]">
              {editando ? `Editar movimiento #${movimiento.id}` : "Registrar movimiento"}
            </h3>
            <p className="text-xs text-slate-500">
              {editando
                ? "Los cambios recalculan los saldos posteriores y quedan auditados."
                : "Registra una operación de bodega con su responsable y trazabilidad."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={campo}>
              Fecha
              <input type="date" value={fechaMov} onChange={(e) => setFechaMov(e.target.value)} required className={input} />
            </label>
            <label className={campo}>
              Tipo de operación
              <select value={tipo} onChange={(e) => cambiarTipo(e.target.value)} className={input}>
                {TIPOS.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>{opcion.etiqueta}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={campo}>
              Categoría de cilindro
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)} required className={input}>
                <option value="">Seleccionar categoría</option>
                {categorias.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.nombre}</option>
                ))}
              </select>
            </label>
            <label className={campo}>
              Bodega
              <select value={bodega} onChange={(e) => setBodega(e.target.value)} className={input}>
                <option value="">Global</option>
                {bodegasDisponibles.map((b) => (
                  <option key={b.id} value={b.id}>{b.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={campo}>
              Cantidad
              <input
                type="number" min="1" value={cantidad}
                onChange={(e) => setCantidad(e.target.value)} required className={input}
              />
            </label>
            {!configActual.estadoFijo && (
              <label className={campo}>
                Estado
                <select value={estado} onChange={(e) => setEstado(e.target.value)} className={input}>
                  <option value="LLENO">LLENO</option>
                  <option value="VACIO">VACIO</option>
                </select>
              </label>
            )}
            {configActual.recuperacion && (
              <label className={campo}>
                Recuperación
                <input
                  type="number" min="0" value={recuperacion}
                  onChange={(e) => setRecuperacion(e.target.value)} className={input}
                />
                <small className="text-[10px] font-medium text-slate-400">Cantidad que vuelve a bodega.</small>
              </label>
            )}
            {configActual.recuperacion && !configActual.estadoRecFijo && (
              <label className={campo}>
                Estado recibido
                <select value={estadoRec} onChange={(e) => setEstadoRec(e.target.value)} className={input}>
                  <option value="VACIO">VACIO</option>
                  <option value="LLENO">LLENO</option>
                </select>
              </label>
            )}
          </div>

          <label className={campo}>
            Motivo {configActual.motivoObligatorio ? <span className="text-red-500">*</span> : <span className="font-normal text-slate-400">(opcional)</span>}
            <input
              type="text" value={motivo} onChange={(e) => setMotivo(e.target.value)}
              required={Boolean(configActual.motivoObligatorio)}
              placeholder={configActual.motivoObligatorio ? "Ej: Daño en carga" : "Motivo del movimiento"}
              className={input}
            />
          </label>

          <label className={campo}>
            Observaciones <span className="font-normal text-slate-400">(opcional)</span>
            <textarea
              value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
              rows={2} placeholder="Detalle para auditoría" className={input}
            />
          </label>

          <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-xs text-slate-600">
            <p className="font-bold uppercase tracking-widest text-slate-500">Resumen de la operación</p>
            <p className="mt-1">
              <strong>{tipo}</strong> · {cantidad || 0} cilindros · estado{" "}
              <strong>{configActual.estadoFijo || estado}</strong>
              {configActual.recuperacion && Number(recuperacion) > 0
                ? ` · recuperación ${recuperacion} ${configActual.estadoRecFijo || estadoRec}`
                : ""}
              {bodega ? ` · ${bodegasDisponibles.find((b) => String(b.id) === String(bodega))?.nombre || "Bodega"}` : " · Global"}
            </p>
          </div>
        </div>

        {(error || validacion) && (
          <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">
            {error || validacion}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={enviando || Boolean(validacion)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FF7900] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E56700] disabled:opacity-50"
          >
            <GameIcon name="check" size={16} />
            {enviando ? "Guardando..." : editando ? "Guardar cambios" : "Registrar movimiento"}
          </button>
        </div>
      </motion.form>
    </div>
  );
}
