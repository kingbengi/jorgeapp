import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { registrarConteo } from "../api";
import GameIcon from "./game/Lucide";

const COLUMNAS = [
  { clave: "salidas_manana", etiqueta: "Salidas", icono: "camion" },
  { clave: "en_bodega", etiqueta: "Bodega", icono: "caja" },
  { clave: "cambios", etiqueta: "Cambios", icono: "check" },
  { clave: "pallets", etiqueta: "Pallets", icono: "caja" },
  { clave: "camiones_local", etiqueta: "Camiones local", icono: "camion" },
];

const VACIO = {
  salidas_manana: 0, en_bodega: 0, cambios: 0,
  pallets: 0, camiones_local: 0,
};

const totalFila = (fila) => COLUMNAS.reduce(
  (suma, columna) => suma + Number(fila[columna.clave] || 0), 0
);

export default function ConteoRapidoModal({ fecha, categorias, filas: filasIniciales, observaciones: observacionInicial, onClose, onGuardado }) {
  const reduce = useReducedMotion();
  const [filas, setFilas] = useState(() => {
    const base = {};
    categorias.forEach((c) => {
      base[c.slug] = { ...VACIO, ...(filasIniciales?.[c.slug] || {}) };
    });
    return base;
  });
  const [observaciones, setObservaciones] = useState(observacionInicial || "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  const totalGeneral = useMemo(
    () => Object.values(filas).reduce((suma, fila) => suma + totalFila(fila), 0),
    [filas]
  );

  const actualizar = (slug, clave, valor) => {
    setFilas((actual) => ({
      ...actual,
      [slug]: { ...actual[slug], [clave]: Math.max(0, Number(valor || 0)) },
    }));
  };

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await registrarConteo({
        fecha,
        observaciones,
        filas: categorias.map((c) => ({
          categoria: c.slug,
          salidas_manana: Number(filas[c.slug]?.salidas_manana || 0),
          en_bodega: Number(filas[c.slug]?.en_bodega || 0),
          cambios: Number(filas[c.slug]?.cambios || 0),
          pallets: Number(filas[c.slug]?.pallets || 0),
          camiones_local: Number(filas[c.slug]?.camiones_local || 0),
        })),
      });
      await onGuardado();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo guardar el conteo.");
      setGuardando(false);
    }
  };

  const inputCls = "w-20 rounded-lg border border-[var(--borde)] bg-[var(--superficie)] px-2 py-2 text-sm font-bold tabular-nums text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-4xl rounded-3xl border border-[var(--borde)] bg-[var(--tarjeta)] p-6 shadow-[var(--sombra)]"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
            <GameIcon name="caja" size={22} />
          </span>
          <div className="flex-1">
            <h3 className="text-lg font-extrabold text-[var(--texto)]">Ingresar conteo de bodega</h3>
            <p className="text-xs text-[var(--texto-suave)]">
              Carga las 4 categorías en un solo paso: salidas + bodega + cambios + pallets + camiones en el local = total.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[var(--texto-suave)] hover:bg-[var(--superficie)]" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--borde)]">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
              <tr>
                <th className="px-4 py-3">Categoría</th>
                {COLUMNAS.map((columna) => (
                  <th key={columna.clave} className="px-3 py-3 text-center">
                    <span className="inline-flex items-center gap-1"><GameIcon name={columna.icono} size={12} /> {columna.etiqueta}</span>
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)]">
              {categorias.map((categoria, i) => (
                <motion.tr
                  key={categoria.slug}
                  initial={reduce ? false : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, delay: 0.03 * i }}
                >
                  <td className="px-4 py-3 font-black text-[var(--texto)]">{categoria.nombre}</td>
                  {COLUMNAS.map((columna) => (
                    <td key={columna.clave} className="px-3 py-3 text-center">
                      <input
                        type="number" min="0"
                        value={filas[categoria.slug]?.[columna.clave] || 0}
                        onChange={(e) => actualizar(categoria.slug, columna.clave, e.target.value)}
                        className={inputCls}
                        aria-label={`${columna.etiqueta} de ${categoria.nombre}`}
                      />
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-black tabular-nums text-[var(--naranja-brillo)]">
                    {totalFila(filas[categoria.slug] || VACIO)}
                  </td>
                </motion.tr>
              ))}
            </tbody>
            <tfoot className="bg-[var(--superficie)] font-bold">
              <tr>
                <td className="px-4 py-3">Totales</td>
                {COLUMNAS.map((columna) => (
                  <td key={columna.clave} className="px-3 py-3 text-center tabular-nums">
                    {Object.values(filas).reduce((s, f) => s + Number(f[columna.clave] || 0), 0)}
                  </td>
                ))}
                <td className="px-4 py-3 text-right font-black tabular-nums text-[var(--naranja-brillo)]">{totalGeneral}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <label className="mt-4 block text-xs font-bold text-[var(--texto-suave)]">
          Observaciones
          <input
            type="text" value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Ej: Cuadre del turno"
            className="mt-1.5 w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2.5 text-sm text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
          />
        </label>

        {error && <p className="mt-3 rounded-xl bg-[var(--peligro)]/10 px-3 py-2 text-sm font-semibold text-[var(--peligro)]">{error}</p>}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold text-[var(--texto)]">
            Total general: <strong className="text-[var(--naranja-brillo)]">{totalGeneral}</strong>
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)]">Cancelar</button>
            <button
              type="button" onClick={guardar} disabled={guardando}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              <GameIcon name="check" size={16} />
              {guardando ? "Guardando..." : "Guardar 4 categorías"}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
