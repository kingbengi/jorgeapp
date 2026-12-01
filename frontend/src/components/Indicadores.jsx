import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./game/Lucide";

const TARJETAS = [
  { clave: "llenos", titulo: "Cilindros llenos", icono: "check", color: "text-green-500", fondo: "bg-green-500/10" },
  { clave: "vacios", titulo: "Cilindros vacíos", icono: "caja", color: "text-sky-400", fondo: "bg-sky-500/10" },
  { clave: "entradas", titulo: "Entradas", icono: "flecha", color: "text-green-500", fondo: "bg-green-500/10" },
  { clave: "salidas", titulo: "Salidas", icono: "target", color: "text-red-400", fondo: "bg-[var(--peligro)]/10" },
  { clave: "mermas", titulo: "Mermas", icono: "alerta", color: "text-[var(--naranja-brillo)]", fondo: "bg-[var(--degradado-naranja-suave)]" },
];

export default function Indicadores({ detalle }) {
  const reduce = useReducedMotion();
  const inventario = detalle?.inventario || {};
  const filas = detalle?.categorias || [];

  const totalLlenos = filas.reduce((sum, f) => sum + Number(f.final_lleno || 0), 0);
  const totalVacios = filas.reduce((sum, f) => sum + Number(f.final_vacio || 0), 0);
  const total = Number(inventario.final ?? totalLlenos + totalVacios);
  const entradas = Number(inventario.entradas ?? filas.reduce((s, f) => s + Number(f.entradas || 0), 0));
  const salidas = Number(inventario.salidas ?? filas.reduce((s, f) => s + Number(f.salidas || 0), 0));
  const mermas = Number(inventario.mermas ?? 0);

  const conteo = detalle?.conteo_fisico || {};
  const saldos = detalle?.saldos || {};
  const diferencias = Object.keys(conteo).reduce((totalDiferencias, slug) => {
    const fisico = conteo[slug] || {};
    const saldo = saldos[slug] || {};
    return (
      totalDiferencias +
      Math.abs(Number(fisico.LLENO || 0) - Number(saldo.LLENO || 0)) +
      Math.abs(Number(fisico.VACIO || 0) - Number(saldo.VACIO || 0))
    );
  }, 0);

  const valores = {
    llenos: totalLlenos,
    vacios: totalVacios,
    entradas,
    salidas,
    mermas,
  };
  const totalColumnas = totalLlenos + totalVacios || 1;
  const pctLlenos = Math.round((totalLlenos / totalColumnas) * 100);

  return (
    <section className="mb-5">
      <div className="grid gap-3 md:grid-cols-3">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5 shadow-[0_8px_24px_rgba(16,24,40,0.06)] md:col-span-2"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">Inventario final</p>
              <p className="mt-1 text-4xl font-black tabular-nums text-[var(--texto)]">{total}</p>
              <p className="mt-1 text-xs text-[var(--texto-suave)]">cilindros en bodega</p>
            </div>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-50 text-[#FF7900]">
              <GameIcon name="caja" size={22} />
            </span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--superficie)]">
            <motion.div
              className="flex h-full"
              initial={false}
              animate={{ width: "100%" }}
              transition={{ duration: 0.3 }}
            >
              <span className="h-full bg-green-500/100" style={{ width: `${pctLlenos}%` }} />
              <span className="h-full bg-sky-400" style={{ width: `${100 - pctLlenos}%` }} />
            </motion.div>
          </div>
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[var(--texto-suave)]">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-green-500/100" /> {totalLlenos} llenos</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-sky-400" /> {totalVacios} vacíos</span>
          </div>
        </motion.div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.04 }}
          className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5 shadow-[0_8px_24px_rgba(16,24,40,0.06)]"
        >
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">Diferencias de inventario</p>
          <p className={`mt-2 text-4xl font-black tabular-nums ${diferencias ? "text-[#EF4444]" : "text-[#22C55E]"}`}>
            {diferencias}
          </p>
          <p className="mt-1 text-xs text-[var(--texto-suave)]">
            {diferencias ? "Revisa el conteo físico antes de cerrar" : "Sin diferencias registradas"}
          </p>
        </motion.div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {TARJETAS.map((tarjeta, i) => (
          <motion.div
            key={tarjeta.clave}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.03 * i }}
            className="flex items-center gap-3 rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-4 shadow-[0_6px_18px_rgba(16,24,40,0.05)]"
          >
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tarjeta.fondo} ${tarjeta.color}`}>
              <GameIcon name={tarjeta.icono} size={19} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-semibold text-[var(--texto-suave)]">{tarjeta.titulo}</span>
              <strong className="block text-xl font-extrabold tabular-nums text-[var(--texto)]">{valores[tarjeta.clave]}</strong>
            </span>
          </motion.div>
        ))}
      </div>

      {total < 0 && (
        <p className="mt-3 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]">
          El inventario final no puede ser negativo. Revisa los movimientos registrados.
        </p>
      )}
    </section>
  );
}
