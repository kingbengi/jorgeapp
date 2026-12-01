import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  actualizarConteo,
  listarConteos,
  obtenerCategorias,
  obtenerInventarioDelDia,
  obtenerResumenSalidasCamiones,
  registrarConteo,
} from "../api";
import GameIcon from "../components/game/Lucide";
import SalidasCamionModal from "../components/SalidasCamionModal";
import ConteoRapidoModal from "../components/ConteoRapidoModal";
import { fechaLocalISO } from "../game/config";

const COLUMNAS = [
  { clave: "salidas_manana", etiqueta: "Salidas camiones (mañana)", corta: "Salidas", icono: "camion" },
  { clave: "en_bodega", etiqueta: "Bodega", corta: "Bodega", icono: "caja" },
  { clave: "cambios", etiqueta: "Cambios", corta: "Cambios", icono: "check" },
  { clave: "pallets", etiqueta: "Pallets", corta: "Pallets", icono: "caja" },
  { clave: "camiones_local", etiqueta: "Camiones en el local", corta: "Camiones", icono: "camion" },
];

const VACIO = {
  salidas_manana: 0, en_bodega: 0, cambios: 0,
  pallets: 0, camiones_local: 0, observaciones: "",
};

const card = "rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]";

function ayerISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return fechaLocalISO(d);
}

function totalFila(fila) {
  return COLUMNAS.reduce((suma, columna) => suma + Number(fila[columna.clave] || 0), 0);
}

export default function ConteoBodega({ onAviso, onActualizado }) {
  const reduce = useReducedMotion();
  const [fecha, setFecha] = useState(() => fechaLocalISO());
  const [categorias, setCategorias] = useState([]);
  const [filas, setFilas] = useState({});
  const [observaciones, setObservaciones] = useState("");
  const [conteos, setConteos] = useState([]);
  const [inventario, setInventario] = useState(null);
  const [resumenCamiones, setResumenCamiones] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [modalSalidas, setModalSalidas] = useState(false);
  const [modalConteo, setModalConteo] = useState(false);
  const [error, setError] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    let conteosData = [];
    try {
      const [cats, lista, detalle, resumen] = await Promise.all([
        obtenerCategorias().catch(() => ({ results: [] })),
        listarConteos({ fecha }).catch(() => ({ results: [] })),
        obtenerInventarioDelDia(fecha).catch(() => null),
        obtenerResumenSalidasCamiones(fecha).catch(() => null),
      ]);
      const categoriasData = cats?.results ?? cats ?? [];
      conteosData = lista?.results ?? lista ?? [];
      setCategorias(categoriasData);
      setConteos(conteosData);
      setInventario(detalle);
      setResumenCamiones(resumen);

      const inicial = {};
      categoriasData.forEach((c) => {
        const guardado = conteosData.find((conteo) => conteo.categoria === c.slug);
        inicial[c.slug] = guardado
          ? {
              salidas_manana: Number(guardado.salidas_manana || 0),
              en_bodega: Number(guardado.en_bodega || 0),
              cambios: Number(guardado.cambios || 0),
              pallets: Number(guardado.pallets || 0),
              camiones_local: Number(guardado.camiones_local || 0),
            }
          : { ...VACIO };
      });
      setFilas(inicial);
      setObservaciones(conteosData[0]?.observaciones || "");
    } catch (err) {
      setError(err.message || "No se pudo cargar el conteo de bodega.");
    } finally {
      setCargando(false);
    }
    return conteosData;
  }, [fecha]);

  useEffect(() => { cargar(); }, [cargar]);

  const totalGeneral = useMemo(
    () => Object.values(filas).reduce((suma, fila) => suma + totalFila(fila), 0),
    [filas]
  );

  const totalesPorColumna = useMemo(() => COLUMNAS.reduce((acc, columna) => {
    acc[columna.clave] = Object.values(filas).reduce(
      (suma, fila) => suma + Number(fila[columna.clave] || 0), 0
    );
    return acc;
  }, {}), [filas]);

  const actualizarCelda = (slug, clave, valor) => {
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
      if (onAviso) onAviso("Conteo de bodega guardado por categoría.");
      await Promise.all([cargar(), onActualizado?.()]);
    } catch (err) {
      setError(err.message || "No se pudo guardar el conteo.");
    } finally {
      setGuardando(false);
    }
  };

  const abrirSalidas = async () => {
    const faltantes = categorias.filter((cat) => !conteos.find((c) => c.categoria === cat.slug));
    if (faltantes.length === 0) {
      setModalSalidas(true);
      return;
    }
    try {
      setGuardando(true);
      setError(null);
      await registrarConteo({
        fecha,
        observaciones,
        filas: faltantes.map((categoria) => ({
          categoria: categoria.slug,
          ...(filas[categoria.slug] || { ...VACIO }),
        })),
      });
      await cargar();
      await onActualizado?.();
      setModalSalidas(true);
    } catch (err) {
      setError(err.message || "No se pudo preparar el conteo para agregar salidas.");
    } finally {
      setGuardando(false);
    }
  };

  const inputCls = "w-20 rounded-lg border border-[var(--borde)] bg-[var(--superficie)] px-2 py-2 text-sm font-bold tabular-nums text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

  return (
    <div className="space-y-5">
      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
              Verificación física
            </p>
            <h2 className="mt-1 text-xl font-black text-[var(--texto)]">Conteo de bodega por categoría</h2>
            <p className="text-xs text-[var(--texto-suave)]">
              Salidas + Bodega + Cambios + Pallets + Camiones en el local = Total
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setModalConteo(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)]"
            >
              <GameIcon name="caja" size={17} /> Ingresar conteo
            </button>
            <label className="flex flex-col gap-1 text-[11px] font-bold text-[var(--texto-suave)]">
              Fecha
              <input
                type="date" value={fecha} onChange={(e) => setFecha(e.target.value)}
                className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)]"
              />
            </label>
            <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
              {[{ id: fechaLocalISO(), label: "Hoy" }, { id: ayerISO(), label: "Ayer" }].map((op) => (
                <button
                  key={op.label} type="button" onClick={() => setFecha(op.id)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${fecha === op.id ? "bg-[var(--degradado-naranja)] text-white" : "text-[var(--texto-suave)]"}`}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--borde-fuerte)] bg-[var(--degradado-naranja-suave)] px-4 py-3">
          <span className="text-xs font-bold text-[var(--texto-suave)]">Total general del conteo</span>
          <motion.strong
            key={totalGeneral}
            initial={reduce ? false : { scale: 0.92 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.18 }}
            className="rounded-lg bg-[var(--degradado-naranja)] px-4 py-1.5 text-xl font-black tabular-nums text-white"
          >
            {totalGeneral}
          </motion.strong>
          {inventario && (
            <span className="ml-auto text-[11px] text-[var(--texto-suave)]">
              Sistema: {inventario.inventario?.final ?? 0} cilindros ·
              L {inventario.inventario?.final_lleno ?? 0} · V {inventario.inventario?.final_vacio ?? 0}
            </span>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]" role="alert">
          <GameIcon name="alerta" size={18} /> {error}
        </div>
      )}

      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[var(--texto)]">Camiones en terreno</h3>
            <p className="text-xs text-[var(--texto-suave)]">
              Cantidad que lleva cada camión según las salidas registradas en {fecha}
            </p>
          </div>
          <span className="rounded-full border border-[var(--borde)] px-3 py-1 text-[11px] font-bold text-[var(--texto-suave)]">
            Total: {resumenCamiones?.total_general ?? 0}
          </span>
        </div>

        {resumenCamiones?.camiones?.length ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {resumenCamiones.camiones.map((camion, i) => (
              <motion.article
                key={camion.camion_id}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: 0.03 * i }}
                className="rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-black text-[var(--texto)]">
                    <GameIcon name="camion" size={17} className="text-[var(--naranja-brillo)]" />
                    {camion.patente}
                  </span>
                  <span className="text-[10px] font-bold text-[var(--texto-suave)]">{camion.estado_display || camion.estado}</span>
                </div>
                <p className="mt-2 text-2xl font-black tabular-nums text-[var(--naranja-brillo)]">
                  {camion.total}
                  <small className="ml-1 text-xs font-bold text-[var(--texto-suave)]">cilindros · {camion.salidas} salida(s)</small>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Object.entries(camion.categorias || {}).map(([slug, cantidad]) => (
                    <span key={slug} className="rounded-full border border-[var(--borde)] bg-[var(--tarjeta)] px-2 py-1 text-[10px] font-bold text-[var(--texto)]">
                      {slug}: {cantidad}
                    </span>
                  ))}
                </div>
              </motion.article>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-dashed border-[var(--borde)] py-8 text-center text-sm text-[var(--texto-suave)]">
            Aún no hay salidas de camiones registradas para esta fecha.
          </div>
        )}
      </section>

      {cargando ? (
        <div className="h-72 animate-pulse rounded-2xl bg-[var(--superficie)]" />
      ) : (
        <section className={card + " p-5"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[var(--texto)]">Detalle por categoría</h3>
              <span className="text-xs text-[var(--texto-suave)]">
                Cantidades guardadas · usa <strong>Ingresar conteo</strong> para editar las 4 categorías juntas
              </span>
            </div>
            <button
              type="button"
              onClick={abrirSalidas}
              disabled={guardando || cargando || categorias.length === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--borde-fuerte)] bg-[var(--degradado-naranja-suave)] px-4 py-2.5 text-sm font-bold text-[var(--naranja-brillo)] hover:brightness-105 disabled:opacity-50"
            >
              <GameIcon name="camion" size={16} /> Agregar salida
            </button>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                <tr>
                  <th className="px-4 py-3">Categoría</th>
                  {COLUMNAS.map((columna) => (
                    <th key={columna.clave} className="px-3 py-3 text-center">{columna.corta}</th>
                  ))}
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--borde)]">
                {categorias.map((categoria, i) => {
                  const fila = filas[categoria.slug] || { ...VACIO };
                  const conteo = conteos.find((c) => c.categoria === categoria.slug);
                  const cantidadSalidas = conteo?.salidas?.length || 0;
                  return (
                    <motion.tr
                      key={categoria.slug}
                      initial={reduce ? false : { opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, delay: 0.03 * i }}
                      className="hover:bg-[var(--superficie)]"
                    >
                      <td className="px-4 py-3">
                        <span className="block font-black text-[var(--texto)]">{categoria.nombre}</span>
                        <small className="text-[var(--texto-suave)]">{categoria.slug}</small>
                      </td>
                      {COLUMNAS.map((columna) => (
                        <td key={columna.clave} className="px-3 py-3 text-center">
                          <span className="font-bold tabular-nums text-[var(--texto)]">
                            {fila[columna.clave] || 0}
                          </span>
                          {columna.clave === "salidas_manana" && cantidadSalidas > 0 && (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--degradado-naranja-suave)] px-2 py-0.5 text-[10px] font-bold text-[var(--naranja-brillo)]">
                                <GameIcon name="camion" size={11} /> {cantidadSalidas}
                              </span>
                            </div>
                          )}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right font-black tabular-nums text-[var(--naranja-brillo)]">
                        {totalFila(fila)}
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[var(--superficie)] font-bold">
                <tr>
                  <td className="px-4 py-3">Totales</td>
                  {COLUMNAS.map((columna) => (
                    <td key={columna.clave} className="px-3 py-3 text-center tabular-nums">
                      {totalesPorColumna[columna.clave] || 0}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-black tabular-nums text-[var(--naranja-brillo)]">{totalGeneral}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {modalConteo && (
        <ConteoRapidoModal
          fecha={fecha}
          categorias={categorias}
          filas={filas}
          observaciones={observaciones}
          onClose={() => setModalConteo(false)}
          onGuardado={async () => {
            await cargar();
            if (onAviso) onAviso("Conteo de las 4 categorías guardado.");
          }}
        />
      )}

      {modalSalidas && (
        <SalidasCamionModal
          items={categorias.map((categoria) => ({
            categoriaSlug: categoria.slug,
            categoriaNombre: categoria.nombre,
            conteo: conteos.find((c) => c.categoria === categoria.slug) || { id: null, salidas: [], salidas_manana: 0 },
          }))}
          onClose={() => setModalSalidas(false)}
          onCambio={async () => {
            await Promise.all([cargar(), onActualizado?.()]);
            if (onAviso) onAviso("Salidas de camiones actualizadas.");
          }}
        />
      )}

      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[var(--texto)]">Historial de conteos</h3>
            <p className="text-xs text-[var(--texto-suave)]">Registros reales por categoría y responsable</p>
          </div>
          <span className="rounded-full border border-[var(--borde)] px-3 py-1 text-[11px] font-bold text-[var(--texto-suave)]">
            {conteos.length} registro(s)
          </span>
        </div>
        {conteos.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[var(--borde)] py-10 text-center text-sm text-[var(--texto-suave)]">
            Aún no hay conteos registrados para esta fecha.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-3 py-3">Categoría</th>
                  <th className="px-3 py-3">Salidas</th>
                  <th className="px-3 py-3">Bodega</th>
                  <th className="px-3 py-3">Cambios</th>
                  <th className="px-3 py-3">Pallets</th>
                  <th className="px-3 py-3">Camiones</th>
                  <th className="px-3 py-3">Total</th>
                  <th className="px-4 py-3">Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--borde)]">
                {conteos.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--superficie)]">
                    <td className="px-4 py-3 font-bold text-[var(--texto)]">{c.fecha}</td>
                    <td className="px-3 py-3 font-semibold">{c.categoria_nombre || c.categoria || "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{c.salidas_manana}</td>
                    <td className="px-3 py-3 tabular-nums">{c.en_bodega}</td>
                    <td className="px-3 py-3 tabular-nums">{c.cambios}</td>
                    <td className="px-3 py-3 tabular-nums">{c.pallets}</td>
                    <td className="px-3 py-3 tabular-nums">{c.camiones_local}</td>
                    <td className="px-3 py-3 font-black tabular-nums text-[var(--naranja-brillo)]">{c.total}</td>
                    <td className="px-4 py-3 text-xs text-[var(--texto-suave)]">{c.usuario_email || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
