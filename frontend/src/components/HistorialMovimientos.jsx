import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./game/Lucide";

const ICONOS = {
  COMPRA: "caja",
  VENTA: "carro",
  MERMA: "alerta",
  DEVOLUCION: "check",
  INTERCAMBIO: "caja",
  CANJE: "camion",
};

const COLORES = {
  COMPRA: "bg-green-50 text-green-700 border-green-200",
  VENTA: "bg-red-50 text-red-700 border-red-200",
  MERMA: "bg-orange-50 text-orange-700 border-orange-200",
  DEVOLUCION: "bg-sky-50 text-sky-700 border-sky-200",
  INTERCAMBIO: "bg-orange-50 text-orange-700 border-orange-200",
  CANJE: "bg-violet-50 text-violet-700 border-violet-200",
  LLENO: "bg-green-50 text-green-700 border-green-200",
  VACIO: "bg-sky-50 text-sky-700 border-sky-200",
};

const badge = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold";

export default function HistorialMovimientos({ movimientos, onValidar, onSolicitarAjuste, onEditar, onEliminar }) {
  const [busqueda, setBusqueda] = useState("");
  const reduce = useReducedMotion();

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return movimientos || [];
    return (movimientos || []).filter((m) =>
      [m.tipo, m.categoria_nombre, m.categoria_slug, m.usuario_email, m.estado, m.bodega_nombre, m.observaciones]
        .filter(Boolean)
        .some((valor) => String(valor).toLowerCase().includes(texto))
    );
  }, [movimientos, busqueda]);

  if (!movimientos || movimientos.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-[var(--tarjeta)] py-12 text-center">
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-[var(--texto-suave)]">
          <GameIcon name="caja" size={24} />
        </span>
        <strong className="block text-sm text-[var(--texto)]">No hay operaciones registradas</strong>
        <p className="mt-1 text-sm text-[var(--texto-suave)]">Registra un movimiento para verlo en el historial.</p>
      </div>
    );
  }

  const entrada = reduce ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } };

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por tipo, categoría, estado o responsable…"
          aria-label="Buscar operaciones"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#F8F9FB] px-4 py-2.5 text-sm outline-none focus:border-[#FF7900]"
        />
        <span className="whitespace-nowrap text-xs font-semibold text-[var(--texto-suave)]">
          {filtrados.length}/{movimientos.length}
        </span>
      </div>

      {filtrados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-[var(--tarjeta)] py-10 text-center text-sm text-[var(--texto-suave)]">
          Sin resultados para “{busqueda}”.
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                <tr>
                  <th className="px-4 py-3">Operación</th>
                  <th className="px-3 py-3">Categoría</th>
                  <th className="px-3 py-3 text-right">Cantidad</th>
                  <th className="px-3 py-3">Estado</th>
                  <th className="px-3 py-3">Bodega</th>
                  <th className="px-3 py-3">Responsable</th>
                  <th className="px-3 py-3">Registro</th>
                  <th className="px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtrados.map((m) => (
                  <motion.tr key={m.id} {...entrada} transition={{ duration: 0.15 }} className="hover:bg-orange-50/40">
                    <td className="px-4 py-3">
                      <span className={`${badge} ${COLORES[m.tipo] || "border-slate-200 bg-slate-50 text-[var(--texto-suave)]"}`}>
                        <GameIcon name={ICONOS[m.tipo] || "caja"} size={13} /> {m.tipo}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-semibold text-[var(--texto)]">{m.categoria_nombre || m.categoria_slug || m.categoria}</td>
                    <td className="px-3 py-3 text-right font-extrabold tabular-nums">{m.cantidad}</td>
                    <td className="px-3 py-3">
                      <span className={`${badge} ${COLORES[m.estado] || "border-slate-200 bg-slate-50 text-[var(--texto-suave)]"}`}>{m.estado}</span>
                      {m.recuperacion > 0 && (
                        <small className="ml-2 font-bold text-sky-600">+{m.recuperacion} {m.estado_recuperacion}</small>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold">{m.bodega_nombre || "Global"}</td>
                    <td className="px-3 py-3 text-xs text-[var(--texto-suave)]">{m.usuario_email || "—"}</td>
                    <td className="px-3 py-3">
                      <span className={`${badge} ${m.validado ? "border-green-200 bg-green-50 text-green-700" : "border-slate-200 bg-slate-50 text-[var(--texto-suave)]"}`}>
                        {m.validado ? "Validado" : "Pendiente"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {!m.validado && (
                          <button type="button" onClick={() => onValidar(m.id)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-[var(--texto-suave)] hover:border-orange-300 hover:text-[#FF7900]">
                            Validar
                          </button>
                        )}
                        {onSolicitarAjuste && (
                          <button type="button" onClick={() => onSolicitarAjuste(m)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-[var(--texto-suave)] hover:border-orange-300 hover:text-[#FF7900]">
                            Solicitar ajuste
                          </button>
                        )}
                        {onEditar && (
                          <button type="button" onClick={() => onEditar(m)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-[var(--texto-suave)] hover:border-orange-300 hover:text-[#FF7900]">
                            <GameIcon name="lapiz" size={12} /> Editar
                          </button>
                        )}
                        {onEliminar && (
                          <button type="button" onClick={() => onEliminar(m)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">
                            <GameIcon name="basura" size={12} /> Eliminar
                          </button>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {filtrados.map((m) => (
              <article key={m.id} className="rounded-2xl border border-slate-200 bg-[var(--tarjeta)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className={`${badge} ${COLORES[m.tipo] || "border-slate-200 bg-slate-50 text-[var(--texto-suave)]"}`}>
                    <GameIcon name={ICONOS[m.tipo] || "caja"} size={13} /> {m.tipo}
                  </span>
                  <span className={`${badge} ${COLORES[m.estado] || "border-slate-200 bg-slate-50 text-[var(--texto-suave)]"}`}>{m.estado}</span>
                </div>
                <strong className="mt-3 block text-sm text-[var(--texto)]">{m.categoria_nombre || m.categoria_slug}</strong>
                <p className="text-xs text-[var(--texto-suave)]">
                  {m.cantidad} cilindros{m.recuperacion > 0 ? ` · +${m.recuperacion} ${m.estado_recuperacion}` : ""}
                </p>
                <small className="block text-[var(--texto-suave)]">{m.bodega_nombre || "Global"} · {m.usuario_email || "—"}</small>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!m.validado && (
                    <button type="button" onClick={() => onValidar(m.id)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold">Validar</button>
                  )}
                  {onSolicitarAjuste && (
                    <button type="button" onClick={() => onSolicitarAjuste(m)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold">Solicitar ajuste</button>
                  )}
                  {onEditar && (
                    <button type="button" onClick={() => onEditar(m)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold">
                      <GameIcon name="lapiz" size={12} /> Editar
                    </button>
                  )}
                  {onEliminar && (
                    <button type="button" onClick={() => onEliminar(m)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600">
                      <GameIcon name="basura" size={12} /> Eliminar
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
