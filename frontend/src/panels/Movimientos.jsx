import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { eliminarMovimiento, listarBodegas, listarMovimientos } from "../api";
import GameIcon from "../components/game/Lucide";
import HistorialMovimientos from "../components/HistorialMovimientos";
import MovimientoFormModal from "../components/MovimientoFormModal";
import { esAdmin, fechaLocalISO } from "../game/config";

const TIPOS = [
  "COMPRA", "VENTA", "MERMA", "ENTRADA", "SALIDA",
  "DEVOLUCION", "INTERCAMBIO", "CANJE",
];

const card = "rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]";

function deltaMovimiento(m) {
  const d = { LLENO: 0, VACIO: 0 };
  const cant = Number(m.cantidad || 0);
  const rec = Number(m.recuperacion || 0);
  if (["COMPRA", "ENTRADA", "DEVOLUCION"].includes(m.tipo)) d[m.estado] += cant;
  else if (["VENTA", "INTERCAMBIO"].includes(m.tipo)) {
    d.LLENO -= cant;
    d.VACIO += rec;
  } else if (m.tipo === "CANJE") {
    d[m.estado] -= cant;
    d[m.estado_recuperacion] += rec;
  }
  return d;
}

export default function Movimientos({ onValidar, onSolicitarAjuste, onIrBodega, usuario, onNotificar, onActualizado }) {
  const reduce = useReducedMotion();
  const admin = esAdmin(usuario);
  const [fecha, setFecha] = useState(() => fechaLocalISO());
  const [tipo, setTipo] = useState("");
  const [bodega, setBodega] = useState("");
  const [estado, setEstado] = useState("");
  const [bodegas, setBodegas] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [formulario, setFormulario] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    listarBodegas().then((data) => setBodegas(data?.results ?? data ?? [])).catch(() => setBodegas([]));
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await listarMovimientos({ fecha, tipo, bodega, estado });
      setMovimientos(data?.results ?? data ?? []);
    } catch (err) {
      setError(err.message || "No se pudo cargar el historial de movimientos.");
    } finally {
      setCargando(false);
    }
  }, [fecha, tipo, bodega, estado]);

  useEffect(() => { cargar(); }, [cargar]);

  const resumen = useMemo(() => {
    let entradas = 0;
    let salidas = 0;
    movimientos.forEach((m) => {
      const d = deltaMovimiento(m);
      entradas += Math.max(d.LLENO, 0) + Math.max(d.VACIO, 0);
      salidas += Math.max(-d.LLENO, 0) + Math.max(-d.VACIO, 0);
    });
    return {
      total: movimientos.length,
      pendientes: movimientos.filter((m) => !m.validado).length,
      entradas,
      salidas,
    };
  }, [movimientos]);

  const limpiar = () => {
    setFecha(fechaLocalISO());
    setTipo("");
    setBodega("");
    setEstado("");
  };

  const abrirCrear = () => setFormulario({ movimiento: null });

  const abrirEditar = (movimiento) => setFormulario({ movimiento });

  const handleGuardado = async () => {
    onNotificar?.(
      formulario?.movimiento
        ? "Movimiento actualizado correctamente."
        : "Movimiento registrado correctamente."
    );
    await cargar();
    onActualizado?.();
  };

  const confirmarEliminar = async () => {
    if (!porEliminar) return;
    setEliminando(true);
    setError(null);
    try {
      await eliminarMovimiento(porEliminar.id);
      setPorEliminar(null);
      onNotificar?.("Movimiento eliminado correctamente.");
      await cargar();
      onActualizado?.();
    } catch (err) {
      setError(err.message || "No se pudo eliminar el movimiento.");
    } finally {
      setEliminando(false);
    }
  };

  const selectCls = "rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-xs font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

  return (
    <div className="space-y-5">
      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">Trazabilidad</p>
            <h2 className="mt-1 text-xl font-black text-[var(--texto)]">Movimientos de bodega</h2>
            <p className="text-xs text-[var(--texto-suave)]">
              Todas las operaciones registradas, con responsable y estado de validación
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={abrirCrear}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)] hover:brightness-105"
            >
              <GameIcon name="plus" size={16} /> Nuevo movimiento
            </button>
            {onIrBodega && (
              <button type="button" onClick={onIrBodega} className="inline-flex items-center gap-2 rounded-xl border border-[var(--borde)] px-4 py-2 text-sm font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]">
                <GameIcon name="caja" size={16} /> Ir a bodega
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icono: "caja", etiqueta: "Movimientos", valor: resumen.total },
            { icono: "check", etiqueta: "Pendientes", valor: resumen.pendientes },
            { icono: "flecha", etiqueta: "Entradas", valor: resumen.entradas },
            { icono: "target", etiqueta: "Salidas", valor: resumen.salidas },
          ].map((item, i) => (
            <motion.div
              key={item.etiqueta}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: 0.03 * i }}
              className="flex items-center gap-3 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-3"
            >
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
                <GameIcon name={item.icono} size={18} />
              </span>
              <span>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--texto-suave)]">{item.etiqueta}</span>
                <strong className="text-xl font-black tabular-nums text-[var(--texto)]">{item.valor}</strong>
              </span>
            </motion.div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-[var(--borde)] pt-4">
          <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
            Fecha
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={selectCls} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={selectCls}>
              <option value="">Todos</option>
              {TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
            Bodega
            <select value={bodega} onChange={(e) => setBodega(e.target.value)} className={selectCls}>
              <option value="">Todas</option>
              {bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
            Estado
            <select value={estado} onChange={(e) => setEstado(e.target.value)} className={selectCls}>
              <option value="">Todos</option>
              <option value="LLENO">LLENO</option>
              <option value="VACIO">VACIO</option>
            </select>
          </label>
          <button type="button" onClick={limpiar} className="rounded-xl border border-[var(--borde)] px-4 py-2 text-xs font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)]">
            Limpiar filtros
          </button>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]" role="alert">
          <GameIcon name="alerta" size={18} /> {error}
        </div>
      )}

      <section className={card + " p-5"}>
        {cargando ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-[var(--superficie)]" />)}
          </div>
        ) : (
          <HistorialMovimientos
            movimientos={movimientos}
            onValidar={async (id) => {
              await onValidar?.(id);
              await cargar();
            }}
            onSolicitarAjuste={onSolicitarAjuste}
            onEditar={admin ? abrirEditar : undefined}
            onEliminar={admin ? (m) => setPorEliminar(m) : undefined}
          />
        )}
      </section>

      {formulario && (
        <MovimientoFormModal
          movimiento={formulario.movimiento}
          fecha={fecha}
          bodegas={bodegas}
          onClose={() => setFormulario(null)}
          onGuardado={handleGuardado}
        />
      )}

      {porEliminar && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_rgba(16,24,40,0.16)]"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600">
                <GameIcon name="basura" size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-extrabold text-[#20242B]">Eliminar movimiento</h3>
                <p className="text-xs text-slate-500">
                  Se eliminará el movimiento #{porEliminar.id} ({porEliminar.tipo} · {porEliminar.cantidad} u.) y se recalcularán los saldos posteriores. Esta acción queda auditada.
                </p>
              </div>
            </div>
            {error && (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">
                {error}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPorEliminar(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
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
    </div>
  );
}
