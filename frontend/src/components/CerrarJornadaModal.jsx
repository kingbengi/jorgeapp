import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cerrarJornada } from "../api";
import GameIcon from "./game/Lucide";

function conteoInicial(detalle) {
  const saldos = detalle?.saldos || {};
  return (detalle?.categorias || []).reduce((acc, fila) => {
    acc[fila.categoria] = {
      LLENO: saldos[fila.categoria]?.LLENO ?? fila.final_lleno ?? 0,
      VACIO: saldos[fila.categoria]?.VACIO ?? fila.final_vacio ?? 0,
    };
    return acc;
  }, {});
}

export default function CerrarJornadaModal({ fecha, detalle, onClose, onCerrada }) {
  const reduce = useReducedMotion();
  const [conteo, setConteo] = useState(() => conteoInicial(detalle));
  const [observaciones, setObservaciones] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const manejarTecla = (e) => {
      if (e.key === "Escape" && !enviando) onClose();
    };
    window.addEventListener("keydown", manejarTecla);
    return () => window.removeEventListener("keydown", manejarTecla);
  }, [enviando, onClose]);

  const actualizar = (slug, estado, valor) => {
    setConteo((actual) => ({
      ...actual,
      [slug]: { ...actual[slug], [estado]: Math.max(0, Number(valor || 0)) },
    }));
    setConfirmado(false);
  };

  const filas = detalle?.categorias || [];
  const diferencias = filas.filter((fila) => {
    const fisico = conteo[fila.categoria] || { LLENO: 0, VACIO: 0 };
    return fisico.LLENO !== fila.final_lleno || fisico.VACIO !== fila.final_vacio;
  });

  const cerrar = async () => {
    if (!confirmado) return;
    setEnviando(true);
    setError(null);
    try {
      await cerrarJornada({ fecha, observaciones, conteo_fisico: conteo });
      await onCerrada();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo cerrar la jornada.");
      setEnviando(false);
    }
  };

  const inputCls = "w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold tabular-nums text-[#20242B] outline-none focus:border-[#FF7900]";

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_rgba(16,24,40,0.16)]"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-50 text-[#FF7900]">
            <GameIcon name="lock" size={22} />
          </span>
          <div className="flex-1">
            <h3 className="text-lg font-extrabold text-[#20242B]">Cerrar jornada del {fecha}</h3>
            <p className="text-xs text-slate-500">Confirma el conteo físico. Esta acción queda registrada en auditoría.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <div className={`mt-5 flex items-center gap-3 rounded-2xl border px-4 py-3 ${
          diferencias.length ? "border-orange-200 bg-orange-50" : "border-green-200 bg-green-50"
        }`}>
          <GameIcon name={diferencias.length ? "alerta" : "check"} size={20} className={diferencias.length ? "text-[#E56700]" : "text-green-600"} />
          <div>
            <strong className={`block text-sm ${diferencias.length ? "text-orange-800" : "text-green-800"}`}>
              {diferencias.length ? `${diferencias.length} categoría(s) con diferencias` : "Todo cuadra"}
            </strong>
            <small className={diferencias.length ? "text-orange-700" : "text-green-700"}>
              {diferencias.length ? "Las diferencias se registrarán en auditoría." : "El conteo físico coincide con el saldo calculado."}
            </small>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-3 py-3">Llenos calc.</th>
                <th className="px-3 py-3">Llenos físico</th>
                <th className="px-3 py-3">Vacíos calc.</th>
                <th className="px-3 py-3">Vacíos físico</th>
                <th className="px-4 py-3">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map((fila) => {
                const fisico = conteo[fila.categoria] || { LLENO: 0, VACIO: 0 };
                const diffLleno = fisico.LLENO - fila.final_lleno;
                const diffVacio = fisico.VACIO - fila.final_vacio;
                const conDiff = diffLleno !== 0 || diffVacio !== 0;
                return (
                  <tr key={fila.categoria} className={conDiff ? "bg-orange-50/50" : ""}>
                    <td className="px-4 py-3 font-bold text-[#20242B]">{fila.nombre}</td>
                    <td className="px-3 py-3 tabular-nums text-slate-600">{fila.final_lleno}</td>
                    <td className="px-3 py-3">
                      <input type="number" min="0" value={fisico.LLENO} onChange={(e) => actualizar(fila.categoria, "LLENO", e.target.value)} className={inputCls} aria-label={`Llenos físicos de ${fila.nombre}`} />
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-600">{fila.final_vacio}</td>
                    <td className="px-3 py-3">
                      <input type="number" min="0" value={fisico.VACIO} onChange={(e) => actualizar(fila.categoria, "VACIO", e.target.value)} className={inputCls} aria-label={`Vacíos físicos de ${fila.nombre}`} />
                    </td>
                    <td className="px-4 py-3">
                      {conDiff ? (
                        <span className="rounded-full bg-orange-100 px-2 py-1 text-[11px] font-bold text-orange-800">
                          {diffLleno !== 0 && `L ${diffLleno > 0 ? "+" : ""}${diffLleno}`}
                          {diffLleno !== 0 && diffVacio !== 0 && " · "}
                          {diffVacio !== 0 && `V ${diffVacio > 0 ? "+" : ""}${diffVacio}`}
                        </span>
                      ) : (
                        <span className="rounded-full bg-green-100 px-2 py-1 text-[11px] font-bold text-green-700">OK</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <label className="mt-4 block text-xs font-bold text-slate-600">
          Observaciones del cierre
          <input
            type="text" value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Ej: Cuadre con bodeguero de turno"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F8F9FB] px-3 py-2.5 text-sm outline-none focus:border-[#FF7900]"
          />
        </label>

        <label className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
          <input
            type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#FF7900]"
          />
          <span>Confirmo que el conteo físico revisado es correcto y autorizo el cierre de la jornada.</span>
        </label>

        {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancelar</button>
          <button
            type="button" onClick={cerrar} disabled={!confirmado || enviando}
            className="inline-flex items-center gap-2 rounded-xl bg-[#EF4444] px-5 py-2.5 text-sm font-bold text-white hover:bg-red-600 disabled:opacity-50"
          >
            <GameIcon name="lock" size={16} />
            {enviando ? "Cerrando..." : "Sí, cerrar jornada"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
