import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { listarMovimientos, obtenerInventarioDelDia } from "../api";
import GameIcon from "../components/game/Lucide";
import { fechaLocalISO } from "../game/config";

const ACCIONES = [
  { id: "conteo", etiqueta: "Registrar conteo", detalle: "Carga las 4 categorías", icono: "check" },
  { id: "inventario", etiqueta: "Ver bodega", detalle: "Existencias de hoy", icono: "caja" },
  { id: "movimientos", etiqueta: "Movimientos", detalle: "Historial del día", icono: "flecha" },
  { id: "flota", etiqueta: "Vehículos", detalle: "Fotos y estado de la flota", icono: "camion" },
];

const card = "rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]";

export default function InicioSimple({ usuario, onNavegar }) {
  const reduce = useReducedMotion();
  const [fecha] = useState(() => fechaLocalISO());
  const [inventario, setInventario] = useState(null);
  const [movimientos, setMovimientos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [detalle, movs] = await Promise.all([
        obtenerInventarioDelDia(fecha),
        listarMovimientos({ fecha }).catch(() => ({ results: [] })),
      ]);
      setInventario(detalle);
      setMovimientos(movs?.results ?? movs ?? []);
    } catch (err) {
      setError(err.message || "No se pudo cargar el resumen del día.");
    } finally {
      setCargando(false);
    }
  }, [fecha]);

  useEffect(() => { cargar(); }, [cargar]);

  const nombre = (usuario?.nombre || "Gustavo").split(/\s+/)[0];
  const resumen = inventario?.inventario || {};
  const pendientes = movimientos.filter((m) => !m.validado).length;

  const tarjetas = [
    { etiqueta: "Total de cilindros", valor: resumen.final ?? 0, icono: "caja" },
    { etiqueta: "Llenos", valor: resumen.final_lleno ?? 0, icono: "check" },
    { etiqueta: "Vacíos", valor: resumen.final_vacio ?? 0, icono: "caja" },
    { etiqueta: "Salidas", valor: resumen.salidas ?? 0, icono: "camion" },
    { etiqueta: "Por validar", valor: pendientes, icono: "reloj" },
  ];

  return (
    <div className="space-y-5">
      <section className={card + " p-6"}>
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
          Bodega · {fecha}
        </p>
        <h1 className="mt-1 text-2xl font-black text-[var(--texto)]">Hola, {nombre}</h1>
        <p className="mt-1 text-sm text-[var(--texto-suave)]">
          Tu trabajo de hoy en un solo lugar. Sin menús ni pantallas extra.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {ACCIONES.map((accion, i) => (
            <motion.button
              key={accion.id}
              type="button"
              onClick={() => onNavegar(accion.id)}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: 0.03 * i }}
              className="flex items-center gap-3 rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-4 text-left transition-colors hover:border-[var(--borde-fuerte)]"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
                <GameIcon name={accion.icono} size={21} />
              </span>
              <span className="min-w-0">
                <strong className="block text-sm font-extrabold text-[var(--texto)]">{accion.etiqueta}</strong>
                <small className="block text-[11px] text-[var(--texto-suave)]">{accion.detalle}</small>
              </span>
              <GameIcon name="flecha" size={15} className="ml-auto shrink-0 text-[var(--texto-suave)]" />
            </motion.button>
          ))}
        </div>
      </section>

      {error && (
        <p className="rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]">
          {error}
        </p>
      )}

      {cargando ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-[var(--superficie)]" />
          ))}
        </div>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {tarjetas.map((tarjeta, i) => (
              <motion.div
                key={tarjeta.etiqueta}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: 0.03 * i }}
                className={card + " p-4"}
              >
                <GameIcon name={tarjeta.icono} size={17} className="text-[var(--naranja-brillo)]" />
                <p className="mt-2 text-[11px] font-bold text-[var(--texto-suave)]">{tarjeta.etiqueta}</p>
                <p className="text-2xl font-black tabular-nums text-[var(--texto)]">{tarjeta.valor}</p>
              </motion.div>
            ))}
          </section>

          <section className={card + " p-5"}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[var(--texto)]">Últimos movimientos</h2>
              <button
                type="button" onClick={() => onNavegar("movimientos")}
                className="rounded-lg border border-[var(--borde)] px-3 py-1.5 text-xs font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)]"
              >
                Ver todos
              </button>
            </div>

            {movimientos.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--texto-suave)]">
                No hay movimientos registrados hoy.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--borde)]">
                {movimientos.slice(0, 5).map((movimiento) => (
                  <li key={movimiento.id} className="flex items-center gap-3 py-3 text-sm">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
                      <GameIcon name="caja" size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[var(--texto)]">
                        {movimiento.tipo} · {movimiento.categoria_nombre || movimiento.categoria_slug || "Categoría"}
                      </strong>
                      <small className="block text-[11px] text-[var(--texto-suave)]">
                        {movimiento.usuario_email || "—"}
                      </small>
                    </span>
                    <span className="font-black tabular-nums text-[var(--texto)]">{movimiento.cantidad}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                      movimiento.validado
                        ? "bg-green-500/15 text-green-500"
                        : "bg-[var(--superficie)] text-[var(--texto-suave)]"
                    }`}>
                      {movimiento.validado ? "Listo" : "Pendiente"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
