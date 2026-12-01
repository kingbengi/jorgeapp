import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { registrarJornadaRapida } from "../api";
import GameIcon from "./game/Lucide";

const COLUMNAS = [
  { clave: "inicial", etiqueta: "Inicial", signo: "" },
  { clave: "compras", etiqueta: "Compras", signo: "+" },
  { clave: "ventas", etiqueta: "Ventas", signo: "−" },
  { clave: "mermas", etiqueta: "Mermas", signo: "−" },
];

function filasIniciales(categorias, detalle, estado = "LLENO", modo = "completo") {
  const origen = categorias?.length
    ? categorias.map((c) => ({ categoria: c.slug, nombre: c.nombre }))
    : (detalle?.categorias || []).map((f) => ({ categoria: f.categoria, nombre: f.nombre }));
  return origen.map((c) => {
    const fila = (detalle?.categorias || []).find((f) => f.categoria === c.categoria);
    const saldo = detalle?.saldos?.[c.categoria]?.[estado]
      ?? (estado === "LLENO" ? fila?.final_lleno : fila?.final_vacio)
      ?? 0;
    return {
      ...c,
      inicial: modo === "inicial" ? Number(saldo || 0) : 0,
      compras: 0,
      ventas: 0,
      mermas: 0,
    };
  });
}

export default function RegistroJornadaRapidoModal({ fecha, categorias, detalle, onClose, onGuardado, modo = "completo", puedeInicial = false }) {
  const reduce = useReducedMotion();
  const esInicial = modo === "inicial" && puedeInicial;
  const columnas = esInicial ? [COLUMNAS[0]] : (puedeInicial ? COLUMNAS : COLUMNAS.filter((c) => c.clave !== "inicial"));
  const [estado, setEstado] = useState("LLENO");
  const [filas, setFilas] = useState(() => filasIniciales(categorias, detalle, "LLENO", modo));
  const [observaciones, setObservaciones] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  // En modo "inicial" los campos se prefijan con el saldo vigente: sin este
  // control el botón Guardar estaba habilitado sin que el usuario escribiera
  // nada y un background update de `detalle` borraba lo escrito.
  const [editado, setEditado] = useState(false);

  useEffect(() => {
    if (editado) return;
    setFilas(filasIniciales(categorias, detalle, estado, modo));
  }, [categorias, detalle, estado, modo, editado]);

  const cambiarEstado = (siguiente) => {
    setEstado(siguiente);
    setEditado(false);
    setFilas(filasIniciales(categorias, detalle, siguiente, modo));
  };

  const hayValores = filas.some((f) =>
    columnas.some((c) => Number(f[c.clave] || 0) > 0)
  ) && (!esInicial || editado);

  const resumen = useMemo(() => filas.reduce((acc, f) => ({
    inicial: acc.inicial + Number(f.inicial || 0),
    compras: acc.compras + Number(f.compras || 0),
    ventas: acc.ventas + Number(f.ventas || 0),
    mermas: acc.mermas + Number(f.mermas || 0),
  }), { inicial: 0, compras: 0, ventas: 0, mermas: 0 }), [filas]);

  const totalFinal = resumen.inicial + resumen.compras - resumen.ventas - resumen.mermas;

  const actualizar = (slug, clave, valor) => {
    setEditado(true);
    setFilas((actual) => actual.map((f) => (
      f.categoria === slug ? { ...f, [clave]: Math.max(0, Number(valor || 0)) } : f
    )));
  };

  const guardar = async () => {
    if (!hayValores) {
      setError("Ingresa al menos un valor en alguna categoría.");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await registrarJornadaRapida({
        fecha,
        estado,
        observaciones,
        filas: filas
          .map((f) => ({
            categoria: f.categoria,
            inicial: puedeInicial ? Number(f.inicial || 0) : 0,
            compras: Number(f.compras || 0),
            ventas: estado === "VACIO" ? 0 : Number(f.ventas || 0),
            mermas: Number(f.mermas || 0),
          }))
          .filter((f) => f.inicial || f.compras || f.ventas || f.mermas),
      });
      await onGuardado();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo registrar la jornada.");
      setEnviando(false);
    }
  };

  const inputCls = "w-20 rounded-lg border border-[var(--borde)] bg-[var(--superficie)] px-2 py-2 text-sm font-bold tabular-nums text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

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
            <GameIcon name="caja" size={22} />
          </span>
          <div className="flex-1">
            <h3 className="text-lg font-extrabold text-[var(--texto)]">
              {esInicial ? "Agregar inventario inicial" : "Agregar inventario de la jornada"}
            </h3>
            <p className="text-xs text-[var(--texto-suave)]">
              {esInicial
                ? "Toma como referencia los saldos que ya tenemos y registra el inventario inicial. Puedes ajustar cada cantidad antes de guardar."
                : puedeInicial
                  ? "Carga inicial, compras, ventas y mermas en un solo paso. Todo se guarda de forma atómica y queda auditado."
                  : "Carga compras, ventas y mermas en un solo paso. Todo se guarda de forma atómica y queda auditado."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[var(--texto-suave)] hover:bg-[var(--superficie)]" aria-label="Cerrar">
            <GameIcon name="close" size={18} />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-[var(--texto-suave)]">Estado de los cilindros</span>
          <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
            {["LLENO", "VACIO"].map((op) => (
              <button
                key={op} type="button" onClick={() => cambiarEstado(op)}
                className={`rounded-lg px-4 py-1.5 text-xs font-bold ${estado === op ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
              >
                {op}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[var(--texto-suave)]">
            {estado === "VACIO" ? "Las ventas no aplican a cilindros vacíos." : "Las ventas descuentan cilindros llenos."}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--borde)]">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
              <tr>
                <th className="px-4 py-3">Categoría</th>
                {columnas.map((c) => (
                  <th key={c.clave} className="px-3 py-3 text-center">
                    {c.signo && <span className="mr-1">{c.signo}</span>}{c.etiqueta}
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)]">
              {filas.map((f) => {
                const resultado = Number(f.inicial || 0) + Number(f.compras || 0) - Number(f.ventas || 0) - Number(f.mermas || 0);
                const saldoActual = detalle?.saldos?.[f.categoria]?.[estado] ?? 0;
                const proyectado = Number(saldoActual) + resultado;
                return (
                  <tr key={f.categoria}>
                    <td className="px-4 py-3 font-bold text-[var(--texto)]">{f.nombre}</td>
                    {columnas.map((c) => (
                      <td key={c.clave} className="px-3 py-3 text-center">
                        <input
                          type="number" min="0" value={f[c.clave]}
                          disabled={c.clave === "ventas" && estado === "VACIO"}
                          onChange={(e) => actualizar(f.categoria, c.clave, e.target.value)}
                          className={inputCls}
                          aria-label={`${c.etiqueta} de ${f.nombre}`}
                        />
                      </td>
                    ))}
                    <td className={`px-4 py-3 text-right font-black tabular-nums ${proyectado < 0 ? "text-[var(--peligro)]" : "text-[var(--texto)]"}`}>
                      {resultado}
                      <small className="block text-[10px] font-semibold text-[var(--texto-suave)]">saldo {proyectado}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-[var(--superficie)] font-bold">
              <tr>
                <td className="px-4 py-3">Totales</td>
                {columnas.map((c) => <td key={c.clave} className="px-3 py-3 text-center tabular-nums">{resumen[c.clave]}</td>)}
                <td className="px-4 py-3 text-right tabular-nums text-[var(--naranja-brillo)]">{totalFinal}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <label className="mt-4 block text-xs font-bold text-[var(--texto-suave)]">
          Observaciones
          <input
            type="text" value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Detalle opcional para auditoría"
            className="mt-1.5 w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2.5 text-sm text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
          />
        </label>

        <div className="mt-3 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-3 text-sm">
          <strong className="text-[var(--texto)]">
            {resumen.inicial} + {resumen.compras} − {resumen.ventas} − {resumen.mermas} = {totalFinal}
          </strong>
          <span className="ml-2 text-xs text-[var(--texto-suave)]">cilindros {estado.toLowerCase()}s</span>
        </div>

        {esInicial && (
          <p className="mt-2 text-[11px] text-[var(--texto-suave)]">
            Estos valores establecen el saldo inicial de la jornada (no se suman dos veces). El total de la fórmula y el initial del día siguiente se calculan automáticamente.
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-3 py-2 text-sm font-semibold text-[var(--peligro)]" role="alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)]">Cancelar</button>
          <button
            type="button" onClick={guardar} disabled={!hayValores || enviando}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            <GameIcon name="check" size={16} />
            {enviando ? "Guardando..." : esInicial ? "Guardar inventario inicial" : "Guardar jornada"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
