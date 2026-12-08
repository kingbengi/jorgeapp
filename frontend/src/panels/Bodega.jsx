import { useMemo, useRef, useState } from "react";
import { eliminarMovimiento } from "../api";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "../components/game/Lucide";
import { EmptyState, LoadingSkeleton, StatCard } from "../components/game/Basicos";
import Indicadores from "../components/Indicadores";
import HistorialMovimientos from "../components/HistorialMovimientos";
import RegistroJornadaRapidoModal from "../components/RegistroJornadaRapidoModal";
import { esAdmin, fechaLocalISO, formatearFecha } from "../game/config";

const ICONOS_OPERACION = {
  COMPRA: "caja", ENTRADA: "camion", VENTA: "carro", MERMA: "alerta",
  DEVOLUCION: "check", INTERCAMBIO: "caja", CANJE: "camion",
};
const PRINCIPALES = ["COMPRA", "VENTA", "MERMA"];

const card = "rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]";
const chip = "inline-flex items-center gap-1.5 rounded-full border border-[var(--borde)] px-2.5 py-1 text-[11px] font-bold text-[var(--texto-suave)]";

function ayerISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return fechaLocalISO(d);
}

function etiquetaEstadoStock(fila) {
  const llenos = Number(fila.final_lleno || 0);
  const vacios = Number(fila.final_vacio || 0);
  const total = llenos + vacios;
  if (total <= 0) return { etiqueta: "Sin stock", tono: "peligro" };
  if (llenos <= 2) return { etiqueta: "Stock bajo", tono: "advertencia" };
  return { etiqueta: "Saldo estable", tono: "exito" };
}

function CategoriaCard({ fila, reduce, onRegistrar }) {
  const llenos = Number(fila.final_lleno || 0);
  const vacios = Number(fila.final_vacio || 0);
  const total = llenos + vacios;
  const pct = total > 0 ? Math.round((llenos / total) * 100) : 0;

  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`${card} relative overflow-hidden p-4`}
    >
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: "var(--borde-fuerte)" }} />
      <div className="flex items-start gap-3">
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-sm font-semibold text-[var(--naranja-brillo)]"
          style={{ background: "var(--superficie)" }}
        >
          {String(fila.nombre).match(/\d+/)?.[0] || "45"}
          <small className="block text-[8px] leading-none">KG</small>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[var(--texto)]">{fila.nombre}</h3>
            <span className={chip}>Total {total}</span>
          </div>
          <p className="text-[11px] text-[var(--texto-suave)]">
            Inicial {fila.inicial} · Final {fila.final}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-green-500/10 px-3 py-2">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-green-600">Llenos</span>
          <strong className="text-2xl font-black tabular-nums text-[var(--texto)]">{llenos}</strong>
        </div>
        <div className="rounded-xl bg-sky-500/10 px-3 py-2">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-sky-600">Vacíos</span>
          <strong className="text-2xl font-black tabular-nums text-[var(--texto)]">{vacios}</strong>
        </div>
      </div>

      <div className="mt-3 text-[11px] font-semibold text-[var(--texto-suave)]">
        {Number(fila.entradas || 0).toLocaleString("es-CL")} en entradas ·{" "}
        {Number(fila.salidas || 0).toLocaleString("es-CL")} en salidas ·{" "}
        {Number(fila.recuperaciones || 0).toLocaleString("es-CL")} en recuperaciones
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--superficie)]">
        <div className="flex h-full">
          <span className="h-full bg-green-500" style={{ width: `${pct}%` }} />
          <span className="h-full bg-sky-400" style={{ width: `${100 - pct}%` }} />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        {(() => {
          const estado = etiquetaEstadoStock(fila);
          return (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold"
              style={{
                background: estado.tono === "peligro" ? "rgba(239,68,68,.14)" : estado.tono === "advertencia" ? "rgba(255,149,7,.16)" : "rgba(34,197,94,.14)",
                color: estado.tono === "peligro" ? "#DC2626" : estado.tono === "advertencia" ? "#EA580C" : "#16A34A",
              }}
            >
              <GameIcon name={estado.tono === "peligro" ? "alerta" : estado.tono === "advertencia" ? "alerta" : "check"} size={12} /> {estado.etiqueta}
            </span>
          );
        })()}
        <button
          type="button"
          onClick={() => onRegistrar("COMPRA")}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--borde)] px-2 py-1 text-[10px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
        >
          <GameIcon name="caja" size={12} /> Reponer
        </button>
      </div>
    </motion.article>
  );
}

export default function Bodega({
  fecha, onFecha, detalle, filtroTipo, onFiltroTipo, movimientos = [], categorias = [], ajustes = [],
  operaciones, cargando, error, onModal, onValidar, onSolicitarAjuste, onVerMovimientos, onActualizado, usuario, onIrConteo,
}) {
  const reduce = useReducedMotion();
  const historialRef = useRef(null);
  const [registroRapido, setRegistroRapido] = useState(false);
  const [modoJornada, setModoJornada] = useState("completo");
  const [masAbierto, setMasAbierto] = useState(false);
  const [vista, setVista] = useState("tarjetas");
  const [estadoMov, setEstadoMov] = useState("todos");
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState(null);
  const admin = esAdmin(usuario);

  const filas = detalle?.categorias || [];
  const inventario = detalle?.inventario || {};
  const totalLlenos = filas.reduce((s, f) => s + Number(f.final_lleno || 0), 0);
  const totalVacios = filas.reduce((s, f) => s + Number(f.final_vacio || 0), 0);
  const negativos = filas.filter((f) => Number(f.final) < 0 || Number(f.final_lleno) < 0 || Number(f.final_vacio) < 0);
  const principales = operaciones.filter((op) => PRINCIPALES.includes(op.valor));
  const secundarias = operaciones.filter((op) => !PRINCIPALES.includes(op.valor));

  const inventarioFinal = inventario.final ?? totalLlenos + totalVacios;
  const movimientosPendientes = movimientos.filter((m) => !m.validado);
  const conteo = detalle?.conteo_fisico || {};
  const saldosConteo = detalle?.saldos || {};
  const diferenciasConteo = Object.keys(conteo).reduce((acumulado, slug) => {
    const fisico = conteo[slug] || {};
    const saldo = saldosConteo[slug] || {};
    return acumulado + Math.abs(Number(fisico.LLENO || 0) - Number(saldo.LLENO || 0))
      + Math.abs(Number(fisico.VACIO || 0) - Number(saldo.VACIO || 0));
  }, 0);
  const estadoBodega = negativos.length > 0
    ? { clave: "crítica", etiqueta: "Crítica", tono: "peligro" }
    : movimientosPendientes.length > 0 || diferenciasConteo > 0
      ? { clave: "atención", etiqueta: "Atención", tono: "advertencia" }
      : { clave: "estable", etiqueta: "Estable", tono: "exito" };

  const movimientosVisibles = useMemo(() => {
    if (estadoMov === "pendientes") return movimientos.filter((m) => !m.validado);
    if (estadoMov === "validados") return movimientos.filter((m) => m.validado);
    return movimientos;
  }, [movimientos, estadoMov]);

  const confirmarEliminar = async () => {
    if (!porEliminar) return;
    setEliminando(true);
    setErrorEliminar(null);
    try {
      await eliminarMovimiento(porEliminar.id);
      setPorEliminar(null);
      if (onActualizado) await onActualizado();
    } catch (err) {
      setErrorEliminar(err.message || "No se pudo eliminar el movimiento.");
    } finally {
      setEliminando(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
              Centro logístico
            </p>
            <h2 className="mt-1 text-xl font-black text-[var(--texto)]">Control de bodega</h2>
            <p className="text-xs text-[var(--texto-suave)]">
              Cilindros llenos y vacíos · trazabilidad por operación
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
              Fecha de jornada
              <input
                type="date" value={fecha} onChange={(e) => onFecha(e.target.value)}
                className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
              />
            </label>
            <div className="mt-5 flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
              <button
                type="button" onClick={() => onFecha(fechaLocalISO())}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${fecha === fechaLocalISO() ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
              >
                Hoy
              </button>
              <button
                type="button" onClick={() => onFecha(ayerISO())}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${fecha === ayerISO() ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
              >
                Ayer
              </button>
            </div>
            {detalle && (
              <span className={`mt-5 rounded-full border px-3 py-1.5 text-[11px] font-bold ${
                detalle.estado === "CERRADA"
                  ? "border-[var(--peligro)]/40 text-[var(--peligro)]"
                  : "border-green-500/40 text-green-500"
              }`}>
                {detalle.estado === "CERRADA" ? "🔒 Cerrada" : "🟢 Abierta"}
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--borde)] pt-4">
          <button
            type="button"
            onClick={() => { setModoJornada("completo"); setRegistroRapido(true); }}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--borde-fuerte)] bg-[var(--degradado-naranja-suave)] px-4 py-2.5 text-sm font-bold text-[var(--naranja-brillo)] hover:brightness-105"
          >
            <GameIcon name="caja" size={17} /> Agregar inventario
          </button>
          <span className="hidden text-[11px] text-[var(--texto-suave)] sm:inline">
            Inicial + compras − ventas − mermas
          </span>
          {principales.map((op) => (
            <button
              key={op.valor}
              type="button"
              onClick={() => onModal(op.valor)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)] transition hover:brightness-105"
            >
              <GameIcon name={ICONOS_OPERACION[op.valor] || "caja"} size={17} />
              {op.etiqueta}
            </button>
          ))}

          <div className="relative">
            <button
              type="button" onClick={() => setMasAbierto((v) => !v)} aria-expanded={masAbierto}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-4 py-2.5 text-sm font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]"
            >
              <GameIcon name="mas" size={16} /> Más operaciones
            </button>
            {masAbierto && (
              <motion.div
                initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
                className="absolute left-0 z-20 mt-2 w-56 rounded-xl border border-[var(--borde)] bg-[var(--tarjeta)] p-2 shadow-[var(--sombra)]"
              >
                {secundarias.map((op) => (
                  <button
                    key={op.valor}
                    type="button"
                    onClick={() => { onModal(op.valor); setMasAbierto(false); }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-[var(--texto)] hover:bg-[var(--superficie)]"
                  >
                    <GameIcon name={ICONOS_OPERACION[op.valor] || "caja"} size={16} />
                    {op.etiqueta}
                  </button>
                ))}
              </motion.div>
            )}
          </div>

          {admin && (
            <button
              type="button" onClick={() => onModal("cerrar")}
              className="ml-auto inline-flex items-center gap-2 rounded-xl border border-[var(--peligro)]/50 px-4 py-2.5 text-sm font-bold text-[var(--peligro)] hover:bg-[var(--peligro)]/10"
            >
              <GameIcon name="candado" size={16} /> Cerrar jornada
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]" role="alert">
          <GameIcon name="alerta" size={18} /> {error}
        </div>
      )}

      {cargando ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-[var(--superficie)]" />)}
        </div>
      ) : filas.length ? (
        <>
          <section className={card + " p-5"}>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">Mi bodega</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard icono="check" etiqueta="Cilindros llenos" valor={totalLlenos} nota="Disponibles para entrega" />
              <StatCard icono="gas" etiqueta="Cilindros vacíos" valor={totalVacios} nota="En recuperación" />
              <StatCard icono="alerta" etiqueta="Alertas" valor={negativos.length} nota={negativos.length ? "Saldos negativos" : "Saldos correctos"} />
            </div>
          </section>

          {negativos.length > 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm" role="alert">
              <GameIcon name="alerta" size={18} className="shrink-0 text-[var(--peligro)]" />
              <span className="text-[var(--texto)]">
                Se detectaron saldos negativos en <strong>{negativos.map((f) => f.nombre).join(", ")}</strong>. Revisa la trazabilidad antes de operar.
              </span>
            </div>
          )}

          <Indicadores detalle={detalle} />

          <section className={card + " p-5"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
                  Fórmula operativa
                </p>
                <h2 className="mt-1 text-base font-extrabold text-[var(--texto)]">
                  Inicial + Compras − Ventas − Mermas = Total
                </h2>
                <p className="text-xs text-[var(--texto-suave)]">
                  El saldo final de cada día es el inicial del siguiente. Llenos y vacíos se controlan por separado.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {admin && (
                  <button
                    type="button"
                    onClick={() => { setModoJornada("inicial"); setRegistroRapido(true); }}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2 text-xs font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)]"
                  >
                    <GameIcon name="caja" size={15} /> + Inventario inicial
                  </button>
                )}
                <span className="rounded-full border border-[var(--borde)] px-3 py-1.5 text-[11px] font-bold text-[var(--texto-suave)]">
                  Jornada {fecha}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-4 text-center">
              {[
                { etiqueta: "Inicial", valor: inventario.inicial ?? 0, signo: "" },
                { etiqueta: "Compras", valor: inventario.compras ?? 0, signo: "+" },
                { etiqueta: "Ventas", valor: inventario.ventas ?? 0, signo: "−" },
                { etiqueta: "Mermas", valor: inventario.mermas ?? 0, signo: "−" },
              ].map((paso, i) => (
                <div key={paso.etiqueta} className="flex items-center gap-2">
                  {i > 0 && <span className="text-xl font-black text-[var(--texto-suave)]">{paso.signo}</span>}
                  <div className="min-w-[92px] rounded-xl bg-[var(--tarjeta)] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--texto-suave)]">{paso.etiqueta}</span>
                    <strong className="text-xl font-black tabular-nums text-[var(--texto)]">{paso.valor}</strong>
                  </div>
                </div>
              ))}
              <span className="text-xl font-black text-[var(--naranja-brillo)]">=</span>
              <div className="min-w-[104px] rounded-xl bg-[var(--degradado-naranja)] px-3 py-2 text-white">
                <span className="block text-[10px] font-bold uppercase tracking-wide opacity-90">Total final</span>
                <strong className="text-2xl font-black tabular-nums">{inventario.final ?? 0}</strong>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                  <tr>
                    <th className="px-4 py-2.5">Categoría</th>
                    <th className="px-3 py-2.5 text-right">Inicial</th>
                    <th className="px-3 py-2.5 text-right">Compras</th>
                    <th className="px-3 py-2.5 text-right">Ventas</th>
                    <th className="px-3 py-2.5 text-right">Mermas</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--borde)]">
                  {filas.map((fila) => (
                    <tr key={fila.categoria}>
                      <td className="px-4 py-2.5 font-bold text-[var(--texto)]">{fila.nombre}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fila.inicial}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-green-500">+{fila.compras}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-red-400">−{fila.ventas}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-orange-400">−{fila.mermas}</td>
                      <td className="px-4 py-2.5 text-right font-black tabular-nums text-[var(--texto)]">
                        {Number(fila.inicial || 0) + Number(fila.compras || 0) - Number(fila.ventas || 0) - Number(fila.mermas || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={card + " p-5"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[var(--texto)]">Inventario por categoría</h2>
                <p className="text-xs text-[var(--texto-suave)]">Llenos y vacíos por tipo de cilindro</p>
              </div>
              <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
                {["tarjetas", "tabla"].map((modo) => (
                  <button
                    key={modo}
                    type="button"
                    onClick={() => setVista(modo)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-bold capitalize ${vista === modo ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
                  >
                    {modo}
                  </button>
                ))}
              </div>
            </div>

            {vista === "tarjetas" ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {filas.map((fila) => (
                  <CategoriaCard
                    key={fila.categoria}
                    fila={fila}
                    reduce={reduce}
                    onRegistrar={onModal}
                  />
                ))}
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                    <tr>
                      <th className="px-4 py-3">Categoría</th><th className="px-3 py-3">Inicial</th>
                      <th className="px-3 py-3">Compras</th><th className="px-3 py-3">Ventas</th>
                      <th className="px-3 py-3">Mermas</th><th className="px-3 py-3">Recup.</th>
                      <th className="px-3 py-3">Llenos</th><th className="px-3 py-3">Vacíos</th>
                      <th className="px-4 py-3">Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--borde)]">
                    {filas.map((fila) => (
                      <tr key={fila.categoria} className="hover:bg-[var(--superficie)]">
                        <td className="px-4 py-3 font-bold text-[var(--texto)]">{fila.nombre}</td>
                        <td className="px-3 py-3 tabular-nums">{fila.inicial}</td>
                        <td className="px-3 py-3 tabular-nums text-green-500">+{fila.compras}</td>
                        <td className="px-3 py-3 tabular-nums text-red-400">−{fila.ventas}</td>
                        <td className="px-3 py-3 tabular-nums text-orange-400">−{fila.mermas}</td>
                        <td className="px-3 py-3 tabular-nums text-sky-400">+{fila.recuperaciones}</td>
                        <td className="px-3 py-3 font-bold tabular-nums text-green-500">{fila.final_lleno}</td>
                        <td className="px-3 py-3 font-bold tabular-nums text-sky-400">{fila.final_vacio}</td>
                        <td className="px-4 py-3 font-black tabular-nums text-[var(--texto)]">{fila.final}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={card + " p-5"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[var(--texto)]">Historial de operaciones</h2>
                <p className="text-xs text-[var(--texto-suave)]">Responsable, estado y trazabilidad de cada movimiento</p>
              </div>
              {onVerMovimientos && (
                <button
                  type="button" onClick={onVerMovimientos}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--borde)] px-4 py-2 text-xs font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]"
                >
                  <GameIcon name="flecha" size={15} /> Ver todos los movimientos
                </button>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
                  {[
                    { id: "todos", label: "Todos" },
                    { id: "pendientes", label: "Pendientes" },
                    { id: "validados", label: "Validados" },
                  ].map((f) => (
                    <button
                      key={f.id} type="button" onClick={() => setEstadoMov(f.id)}
                      className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${estadoMov === f.id ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-[11px] font-bold text-[var(--texto-suave)]">
                  <GameIcon name="filtro" size={14} />
                  <select
                    aria-label="Filtrar por tipo"
                    value={filtroTipo} onChange={(e) => onFiltroTipo(e.target.value)}
                    className="rounded-lg border border-[var(--borde)] bg-[var(--superficie)] px-2 py-1.5 text-xs font-semibold text-[var(--texto)]"
                  >
                    <option value="">Todos los tipos</option>
                    {operaciones.map((op) => <option key={op.valor} value={op.valor}>{op.valor}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div className="mt-4">
              <HistorialMovimientos
                movimientos={movimientosVisibles}
                onValidar={onValidar}
                onSolicitarAjuste={onSolicitarAjuste}
                onEliminar={admin ? (m) => { setErrorEliminar(null); setPorEliminar(m); } : undefined}
              />
            </div>
            {ajustes.length > 0 && (
              <p className="mt-3 text-xs text-[var(--texto-suave)]">
                {ajustes.length} solicitud(es) de ajuste pendiente(s) de revisión administrativa.
              </p>
            )}
          </section>
        </>
      ) : (
        <EmptyState
          icono="caja"
          titulo="Aún no hay inventario para esta fecha"
          mensaje="Registra una compra para iniciar la jornada y comenzar el control de llenos y vacíos."
          accion={
            <button type="button" onClick={() => onModal("COMPRA")} className="rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white">
              Registrar primera compra
            </button>
          }
        />
      )}

      {registroRapido && (
        <RegistroJornadaRapidoModal
          fecha={fecha}
          categorias={categorias}
          detalle={detalle}
          modo={modoJornada}
          puedeInicial={admin}
          onClose={() => setRegistroRapido(false)}
          onGuardado={async () => {
            setRegistroRapido(false);
            if (onActualizado) await onActualizado();
          }}
        />
      )}

      {porEliminar && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-md rounded-3xl border border-[var(--borde)] bg-[var(--tarjeta)] p-6 shadow-[var(--sombra)]"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-500/10 text-red-400">
                <GameIcon name="basura" size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-extrabold text-[var(--texto)]">Eliminar movimiento</h3>
                <p className="text-xs text-[var(--texto-suave)]">
                  Se eliminará el movimiento #{porEliminar.id} ({porEliminar.tipo} · {porEliminar.cantidad} u.) y se recalcularán los saldos posteriores. Esta acción queda auditada.
                </p>
              </div>
            </div>
            {errorEliminar && (
              <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-400" role="alert">
                {errorEliminar}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPorEliminar(null)}
                className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto-suave)] hover:bg-[var(--superficie)]"
                disabled={eliminando}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarEliminar}
                disabled={eliminando}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <GameIcon name="basura" size={16} />
                {eliminando ? "Eliminando..." : "Eliminar"}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      <p className="text-center text-[11px] text-[var(--texto-suave)]">
        Final = Inicial + Compras − Ventas − Mermas · Llenos y vacíos se controlan por separado ·
        Cada operación conserva responsable, validación y auditoría.
      </p>
    </div>
  );
}
