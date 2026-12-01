import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { agregarSalidaCamion, eliminarSalidaCamion, listarCamiones } from "../api";
import GameIcon from "./game/Lucide";

function crearCantidades(items = []) {
  return items.reduce((acc, item) => {
    acc[item.categoriaSlug] = 1;
    return acc;
  }, {});
}

export default function SalidasCamionModal({ items = [], onClose, onCambio }) {
  const reduce = useReducedMotion();
  const [camiones, setCamiones] = useState([]);
  const [camionId, setCamionId] = useState("");
  const [cantidades, setCantidades] = useState(() => crearCantidades(items));
  const [hora, setHora] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setCantidades(crearCantidades(items));
  }, [items]);

  useEffect(() => {
    listarCamiones({ activo: "true", estado: "OPERATIVO" })
      .then((data) => {
        const lista = (data?.results ?? data ?? []).filter(
          (c) => c.activo && (c.estado || "OPERATIVO") === "OPERATIVO"
        );
        setCamiones(lista);
        if (lista.length) setCamionId(String(lista[0].id));
      })
      .catch((err) => setError(err.message || "No se pudieron cargar los camiones."))
      .finally(() => setCargando(false));
  }, []);

  const salidasPorCategoria = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        salidas: item.conteo?.salidas || [],
      })),
    [items]
  );

  const totalSalidas = salidasPorCategoria.reduce(
    (suma, item) => suma + Number(item.conteo?.salidas_manana || 0),
    0
  );

  const actualizarCantidad = (slug, valor) => {
    setCantidades((actual) => ({
      ...actual,
      [slug]: Math.max(0, Number(valor || 0)),
    }));
  };

  const agregar = async () => {
    if (!camionId) {
      setError("Selecciona un camión.");
      return;
    }
    const pendientes = items.filter((item) => Number(cantidades[item.categoriaSlug] || 0) > 0);
    if (!pendientes.length) {
      setError("Ingresa una cantidad mayor a 0 en al menos una categoría.");
      return;
    }
    if (pendientes.some((item) => !item.conteo?.id)) {
      setError("Falta preparar el conteo de alguna categoría. Cierra y vuelve a intentarlo.");
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      await Promise.all(
        pendientes.map((item) =>
          agregarSalidaCamion(item.conteo.id, {
            camion: Number(camionId),
            cantidad: Number(cantidades[item.categoriaSlug] || 0),
            hora: hora || null,
            observaciones,
          })
        )
      );
      setCantidades(crearCantidades(items));
      setHora("");
      setObservaciones("");
      await onCambio?.();
    } catch (err) {
      setError(err.message || "No se pudo agregar la salida.");
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (salidaId) => {
    setError(null);
    try {
      await eliminarSalidaCamion(salidaId);
      await onCambio?.();
    } catch (err) {
      setError(err.message || "No se pudo eliminar la salida.");
    }
  };

  const inputCls =
    "w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2.5 text-sm text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-3xl rounded-3xl border border-[var(--borde)] bg-[var(--tarjeta)] p-6 shadow-[var(--sombra)]"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
            <GameIcon name="camion" size={22} />
          </span>
          <div className="flex-1">
            <h3 className="text-lg font-extrabold text-[var(--texto)]">Salidas de camiones</h3>
            <p className="text-xs text-[var(--texto-suave)]">
              Registra una salida para el camión seleccionado en los 4 productos del conteo.
            </p>
            <p className="mt-1 text-[11px] text-[var(--texto-suave)]">
              Total salidas registradas: <strong>{totalSalidas}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[var(--texto-suave)] hover:bg-[var(--superficie)]" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr,1fr]">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">Salidas registradas</p>
            <div className="max-h-64 space-y-3 overflow-y-auto rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-3">
              {salidasPorCategoria.every((item) => item.salidas.length === 0) ? (
                <p className="py-6 text-center text-sm text-[var(--texto-suave)]">Aún no hay salidas registradas.</p>
              ) : (
                salidasPorCategoria.map((item) => (
                  <div key={item.categoriaSlug} className="rounded-xl border border-[var(--borde)] bg-[var(--tarjeta)] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <strong className="text-sm text-[var(--texto)]">{item.categoriaNombre}</strong>
                      <span className="text-[11px] text-[var(--texto-suave)]">{item.salidas.length} salida(s)</span>
                    </div>
                    {item.salidas.length ? (
                      <ul className="space-y-2">
                        {item.salidas.map((salida) => (
                          <li key={salida.id} className="flex items-center gap-2 rounded-lg bg-[var(--superficie)] px-3 py-2 text-sm">
                            <GameIcon name="camion" size={14} className="text-[var(--naranja-brillo)]" />
                            <strong className="flex-1 text-[var(--texto)]">{salida.camion_patente || "Camión"}</strong>
                            <span className="tabular-nums text-[var(--texto)]">{salida.cantidad}</span>
                            {salida.hora && <small className="text-[var(--texto-suave)]">{salida.hora}</small>}
                            <button
                              type="button"
                              onClick={() => eliminar(salida.id)}
                              className="rounded-lg p-1 text-[var(--texto-suave)] hover:bg-[var(--peligro)]/10 hover:text-[var(--peligro)]"
                              aria-label={`Eliminar salida de ${salida.camion_patente}`}
                            >
                              <GameIcon name="close" size={14} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[var(--texto-suave)]">Sin salidas.</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">Agregar salida</p>
            {cargando ? (
              <div className="h-24 animate-pulse rounded-xl bg-[var(--superficie)]" />
            ) : camiones.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--borde)] p-4 text-center text-sm text-[var(--texto-suave)]">
                No hay camiones operativos disponibles. Los camiones en pana, mantenimiento o fuera de servicio no se pueden seleccionar.
              </div>
            ) : (
              <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-[var(--borde)] p-2">
                {camiones.map((camion) => (
                  <label
                    key={camion.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${camionId === String(camion.id) ? "bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]" : "text-[var(--texto)] hover:bg-[var(--superficie)]"}`}
                  >
                    <input
                      type="radio"
                      name="camion"
                      value={camion.id}
                      checked={camionId === String(camion.id)}
                      onChange={() => setCamionId(String(camion.id))}
                      className="accent-[var(--naranja)]"
                    />
                    <GameIcon name="camion" size={16} />
                    <span className="flex-1">{camion.patente}</span>
                    <small className="text-[var(--texto-suave)]">{camion.estado_display || camion.estado || "Operativo"}</small>
                  </label>
                ))}
              </div>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-[var(--texto-suave)]">
                Hora
                <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={inputCls} />
              </label>
              <label className="text-xs font-bold text-[var(--texto-suave)]">
                Observaciones
                <input type="text" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Opcional" className={inputCls} />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-4">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">Cantidad por producto</p>
          <div className="grid grid-cols-4 gap-3">
            {items.map((item) => (
              <label key={item.categoriaSlug} className="text-xs font-bold text-[var(--texto-suave)]">
                {item.categoriaNombre}
                <input
                  type="number"
                  min="0"
                  value={cantidades[item.categoriaSlug] ?? 0}
                  onChange={(e) => actualizarCantidad(item.categoriaSlug, e.target.value)}
                  className={inputCls}
                />
              </label>
            ))}
          </div>
        </div>

        {error && <p className="mt-3 rounded-xl bg-[var(--peligro)]/10 px-3 py-2 text-sm font-semibold text-[var(--peligro)]">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)]">Cerrar</button>
          <button
            type="button"
            onClick={agregar}
            disabled={guardando || !camionId}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            <GameIcon name="check" size={16} />
            {guardando ? "Agregando..." : "Agregar salida"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}