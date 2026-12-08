import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "../components/game/Lucide";
import { EmptyState, LoadingSkeleton, StatCard } from "../components/game/Basicos";
import {
  actualizarCamion,
  crearCamion,
  eliminarCamion,
  eliminarFotoCamion,
  listarCamiones,
  subirFotoCamion,
} from "../api";
import { esAdmin, esGustavo, formatearFechaHora } from "../game/config";

const card = "rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]";
const campo =
  "w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)] disabled:opacity-60";
const botonSuave =
  "inline-flex items-center gap-1.5 rounded-xl border border-[var(--borde)] px-3 py-2 text-[11px] font-bold text-[var(--texto-suave)] transition hover:border-[var(--borde-fuerte)] hover:text-[var(--texto)]";

const ESTADOS = [
  { valor: "OPERATIVO", etiqueta: "Operativo", color: "#22C55E", fondo: "rgba(34,197,94,0.12)" },
  { valor: "PANA", etiqueta: "En pana", color: "#EF4444", fondo: "rgba(239,68,68,0.12)" },
  { valor: "MANTENIMIENTO", etiqueta: "Mantenimiento", color: "#F59E0B", fondo: "rgba(245,158,11,0.14)" },
  { valor: "FUERA_SERVICIO", etiqueta: "Fuera de servicio", color: "#94A3B8", fondo: "rgba(148,163,184,0.16)" },
];

const ESTADO_INFO = Object.fromEntries(ESTADOS.map((estado) => [estado.valor, estado]));
const ORDENES = [
  { valor: "patente", etiqueta: "Patente (A–Z)" },
  { valor: "estado", etiqueta: "Por estado" },
  { valor: "recientes", etiqueta: "Más recientes" },
];
const MAX_FOTO_BYTES = 5 * 1024 * 1024;

function usarEscape(onClose, activo = true) {
  useEffect(() => {
    if (!activo) return undefined;
    const manejador = (evento) => {
      if (evento.key === "Escape") onClose();
    };
    window.addEventListener("keydown", manejador);
    return () => window.removeEventListener("keydown", manejador);
  }, [onClose, activo]);
}

function EstadoBadge({ estado }) {
  const info = ESTADO_INFO[estado] || ESTADO_INFO.OPERATIVO;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold"
      style={{ color: info.color, borderColor: `${info.color}66`, background: info.fondo }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: info.color }} />
      {info.etiqueta}
    </span>
  );
}

function MiniFoto({ vehiculo, className = "h-11 w-14", onClick }) {
  const url = vehiculo?.foto_url || null;
  const contenido = url ? (
    <img src={url} alt={`Vehículo ${vehiculo.patente}`} className="h-full w-full object-cover" />
  ) : (
    <GameIcon name="camion" size={18} className="text-[var(--texto-suave)]" />
  );
  const clases = `grid ${className} shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--borde)] bg-[var(--superficie)]`;
  if (!onClick) return <span className={clases}>{contenido}</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ver foto del vehículo ${vehiculo.patente}`}
      className={`${clases} transition hover:border-[var(--naranja)]`}
    >
      {contenido}
    </button>
  );
}

function VehiculoModal({ vehiculo, onClose, onGuardado, onFotoEliminada, soloFoto = false, soloLectura = false }) {
  const editando = Boolean(vehiculo);
  const [form, setForm] = useState({
    patente: vehiculo?.patente || "",
    estado: vehiculo?.estado || "OPERATIVO",
    motivo: vehiculo?.motivo || "",
    observaciones: vehiculo?.observaciones || "",
    activo: vehiculo?.activo ?? true,
  });
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [fotoActual, setFotoActual] = useState(vehiculo?.foto_url || null);
  const [quitandoFoto, setQuitandoFoto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const deshabilitado = soloLectura || guardando || quitandoFoto;

  usarEscape(onClose);

  useEffect(() => {
    if (!fotoFile) {
      setFotoPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(fotoFile);
    setFotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [fotoFile]);

  const seleccionarFoto = (evento) => {
    const archivo = evento.target.files?.[0];
    setError(null);
    if (!archivo) {
      setFotoFile(null);
      return;
    }
    if (!String(archivo.type || "").startsWith("image/")) {
      setError("Selecciona un archivo de imagen.");
      evento.target.value = "";
      return;
    }
    if (archivo.size > MAX_FOTO_BYTES) {
      setError("La foto no debe superar los 5 MB.");
      evento.target.value = "";
      return;
    }
    setFotoFile(archivo);
    evento.target.value = "";
  };

  const quitarFoto = async () => {
    setError(null);
    if (soloLectura) return;
    if (!editando) {
      setFotoFile(null);
      setFotoActual(null);
      return;
    }
    setQuitandoFoto(true);
    try {
      const actualizado = await eliminarFotoCamion(vehiculo.id);
      setFotoFile(null);
      setFotoActual(null);
      onFotoEliminada(actualizado);
    } catch (err) {
      setError(err.message || "No se pudo quitar la foto.");
    } finally {
      setQuitandoFoto(false);
    }
  };

  const actualizar = (campoNombre, valor) => {
    setForm((actual) => ({
      ...actual,
      [campoNombre]: valor,
      ...(campoNombre === "estado" && valor === "OPERATIVO" ? { motivo: "" } : {}),
    }));
  };

  const enviar = async (evento) => {
    evento.preventDefault();
    if (soloLectura) return;
    setGuardando(true);
    setError(null);
    if (soloFoto) {
      if (!fotoFile) {
        setError("Selecciona una foto para guardar.");
        setGuardando(false);
        return;
      }
      try {
        const guardado = await subirFotoCamion(vehiculo.id, fotoFile);
        onGuardado(guardado, true, true);
      } catch (err) {
        setError(err.message || "No se pudo guardar la foto.");
      } finally {
        setGuardando(false);
      }
      return;
    }
    const payload = {
      patente: form.patente.trim().toUpperCase(),
      estado: form.estado,
      motivo: form.motivo.trim(),
      observaciones: form.observaciones.trim(),
      activo: form.activo,
    };
    if (payload.estado === "PANA" && !payload.motivo) {
      setError("Indica el motivo de la pana del vehículo.");
      setGuardando(false);
      return;
    }
    const datos = new FormData();
    Object.entries(payload).forEach(([clave, valor]) => {
      datos.append(clave, typeof valor === "boolean" ? String(valor) : valor);
    });
    if (fotoFile) datos.append("foto", fotoFile);
    try {
      const guardado = editando
        ? await actualizarCamion(vehiculo.id, datos)
        : await crearCamion(datos);
      onGuardado(guardado, editando);
    } catch (err) {
      setError(err.message || "No se pudo guardar el vehículo.");
    } finally {
      setGuardando(false);
    }
  };

  const titulo = soloLectura
    ? `Vehículo ${vehiculo.patente}`
    : soloFoto
      ? `Foto del vehículo ${vehiculo.patente}`
      : editando
        ? `Editar vehículo ${vehiculo.patente}`
        : "Agregar vehículo";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehiculo-modal-titulo"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={enviar}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--borde-fuerte)] bg-[var(--tarjeta)] p-5 shadow-[var(--sombra)]"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
              {soloLectura ? "Detalles" : soloFoto ? "Fotos de la flota" : "Vehículos"}
            </p>
            <h2 id="vehiculo-modal-titulo" className="mt-1 text-lg font-black text-[var(--texto)]">
              {titulo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario"
            className="rounded-lg p-1.5 text-[var(--texto-suave)] hover:bg-[var(--superficie)] hover:text-[var(--texto)]"
          >
            <GameIcon name="close" size={18} />
          </button>
        </div>

        {error && (
          <p
            className="mb-3 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-3 py-2 text-sm font-semibold text-[var(--peligro)]"
            role="alert"
          >
            {error}
          </p>
        )}

        {soloLectura && (
          <p className="mb-3 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-[11px] font-semibold text-[var(--texto-suave)]">
            Consulta de solo lectura. Solo un administrador puede modificar estos datos.
          </p>
        )}

        {soloFoto && (
          <p className="mb-3 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-[11px] font-semibold text-[var(--texto-suave)]">
            Puedes actualizar o quitar la foto. Los demás datos del vehículo los administra un administrador.
          </p>
        )}

        <div className="mb-4 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--borde)] bg-[var(--fondo-2)]">
              {fotoPreview || fotoActual ? (
                <img
                  src={fotoPreview || fotoActual}
                  alt={`Foto del vehículo ${vehiculo?.patente || ""}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <GameIcon name="camion" size={28} className="text-[var(--texto-suave)]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--texto)]">Foto del vehículo</p>
              <p className="text-[11px] text-[var(--texto-suave)]">JPG, PNG o WebP · máximo 5 MB</p>
              {!soloLectura && (
                <>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--borde-fuerte)] bg-[var(--degradado-naranja-suave)] px-3 py-1.5 text-[11px] font-bold text-[var(--naranja-brillo)] hover:brightness-105">
                      <GameIcon name="camara" size={14} />
                      Tomar foto
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={seleccionarFoto}
                        aria-label="Tomar foto del vehículo con la cámara"
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--borde)] px-3 py-1.5 text-[11px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--texto)]">
                      <GameIcon name="galeria" size={14} />
                      {fotoActual || fotoFile ? "Cambiar foto" : "Elegir de galería"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={seleccionarFoto}
                        aria-label="Elegir foto del vehículo desde la galería"
                      />
                    </label>
                    {(fotoActual || fotoFile) && (
                      <button
                        type="button"
                        onClick={quitarFoto}
                        disabled={quitandoFoto}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--peligro)]/40 px-3 py-1.5 text-[11px] font-bold text-[var(--peligro)] hover:bg-[var(--peligro)]/10 disabled:opacity-60"
                      >
                        <GameIcon name="basura" size={13} />
                        {quitandoFoto ? "Quitando..." : "Quitar foto"}
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-[var(--texto-suave)]">
                    En el celular, “Tomar foto” abre la cámara y “Elegir de galería” usa una imagen guardada.
                  </p>
                  {fotoFile && (
                    <p className="mt-1 truncate text-[10px] text-[var(--texto-suave)]">{fotoFile.name}</p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {!soloFoto && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)] sm:col-span-1">
                Patente *
                <input
                  className={campo}
                  value={form.patente}
                  onChange={(evento) => actualizar("patente", evento.target.value.toUpperCase())}
                  placeholder="Ej: WBFG59"
                  maxLength={10}
                  required={!soloLectura}
                  disabled={deshabilitado}
                  autoFocus={!soloLectura}
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)]">
                Estado
                <select
                  className={campo}
                  value={form.estado}
                  onChange={(evento) => actualizar("estado", evento.target.value)}
                  disabled={deshabilitado}
                >
                  {ESTADOS.map((estado) => (
                    <option key={estado.valor} value={estado.valor}>
                      {estado.etiqueta}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)] sm:col-span-2">
                Motivo {form.estado === "PANA" && !soloLectura ? "*" : "(opcional)"}
                <input
                  className={campo}
                  value={form.motivo}
                  onChange={(evento) => actualizar("motivo", evento.target.value)}
                  placeholder="Ej: PANA TEMPERATURA"
                  maxLength={255}
                  disabled={deshabilitado || form.estado === "OPERATIVO"}
                  required={form.estado === "PANA" && !soloLectura}
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)] sm:col-span-2">
                Observaciones
                <textarea
                  className={`${campo} min-h-[76px] resize-y`}
                  value={form.observaciones}
                  onChange={(evento) => actualizar("observaciones", evento.target.value)}
                  placeholder="Detalles adicionales del vehículo"
                  disabled={deshabilitado}
                />
              </label>
            </div>

            <label className="mt-3 flex items-center gap-2 text-xs font-bold text-[var(--texto-suave)]">
              <input
                type="checkbox"
                checked={form.activo}
                onChange={(evento) => actualizar("activo", evento.target.checked)}
                className="h-4 w-4 accent-[var(--naranja)]"
                disabled={deshabilitado}
              />
              Vehículo activo en la flota
            </label>
          </>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]"
          >
            {soloLectura ? "Cerrar" : "Cancelar"}
          </button>
          {!soloLectura && (
            <button
              type="submit"
              disabled={guardando}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)] transition hover:brightness-105 disabled:opacity-60"
            >
              <GameIcon name="check" size={16} />
              {guardando
                ? "Guardando..."
                : soloFoto
                  ? "Guardar foto"
                  : editando
                    ? "Guardar cambios"
                    : "Agregar vehículo"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function ConfirmarEliminar({ vehiculo, onClose, onConfirmar, eliminando }) {
  usarEscape(onClose, !eliminando);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehiculo-eliminar-titulo"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !eliminando) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--borde-fuerte)] bg-[var(--tarjeta)] p-5 shadow-[var(--sombra)]">
        <h2 id="vehiculo-eliminar-titulo" className="text-lg font-black text-[var(--texto)]">
          Eliminar vehículo
        </h2>
        <p className="mt-2 text-sm text-[var(--texto-suave)]">
          ¿Seguro que quieres eliminar el vehículo{" "}
          <strong className="text-[var(--texto)]">{vehiculo.patente}</strong>? Esta acción queda registrada en auditoría.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={eliminando}
            className="rounded-xl bg-[var(--peligro)] px-4 py-2.5 text-sm font-bold text-white hover:brightness-105 disabled:opacity-60"
          >
            {eliminando ? "Eliminando..." : "Eliminar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function FotoGrande({ vehiculo, onClose }) {
  usarEscape(onClose);
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto del vehículo ${vehiculo.patente}`}
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) onClose();
      }}
    >
      <div className="mb-3 flex w-full max-w-4xl items-center justify-between gap-3 text-white">
        <strong className="text-base font-black tracking-wide">{vehiculo.patente}</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar foto"
          className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
        >
          <GameIcon name="close" size={20} />
        </button>
      </div>
      <img
        src={vehiculo.foto_url}
        alt={`Foto del vehículo ${vehiculo.patente}`}
        className="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl"
      />
    </div>
  );
}

function ResumenDisponibilidad({ conteos, total, filtro, onFiltrar, reduce }) {
  const segmentos = ESTADOS.filter((estado) => conteos[estado.valor] > 0);
  const porcentaje = total ? Math.round((conteos.OPERATIVO / total) * 100) : 0;
  return (
    <section className={card + " p-5"}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
            Disponibilidad de la flota
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <h2 className="text-2xl font-black text-[var(--texto)]">{porcentaje}%</h2>
            <span className="text-xs font-semibold text-[var(--texto-suave)]">operativo</span>
          </div>
          <p className="text-xs text-[var(--texto-suave)]">
            {conteos.OPERATIVO} de {total} unidades listas para operar
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {segmentos.map((estado) => (
            <button
              key={estado.valor}
              type="button"
              onClick={() => onFiltrar(filtro === estado.valor ? "" : estado.valor)}
              aria-pressed={filtro === estado.valor}
              title={`Filtrar por ${estado.etiqueta}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${
                filtro === estado.valor
                  ? "border-[var(--borde-fuerte)] bg-[var(--superficie)] text-[var(--texto)]"
                  : "border-[var(--borde)] text-[var(--texto-suave)] hover:text-[var(--texto)]"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: estado.color }} />
              {estado.etiqueta}
              <span className="tabular-nums opacity-70">{conteos[estado.valor]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--fondo-2)]" role="presentation">
        {segmentos.map((estado) => (
          <motion.button
            key={estado.valor}
            type="button"
            onClick={() => onFiltrar(filtro === estado.valor ? "" : estado.valor)}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${(conteos[estado.valor] / total) * 100}%` }}
            transition={{ duration: 0.4 }}
            title={`${estado.etiqueta}: ${conteos[estado.valor]}`}
            aria-label={`${estado.etiqueta}: ${conteos[estado.valor]} de ${total}`}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ background: estado.color }}
          />
        ))}
      </div>
    </section>
  );
}

export default function Vehiculos({ usuario }) {
  const reduce = useReducedMotion();
  const admin = esAdmin(usuario);
  const gustavo = esGustavo(usuario);
  const [camiones, setCamiones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [orden, setOrden] = useState("patente");
  const [vista, setVista] = useState("tabla");
  const [modal, setModal] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  const [fotoGrande, setFotoGrande] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await listarCamiones();
      const lista = Array.isArray(data) ? data : data?.results ?? [];
      setCamiones(lista);
    } catch (err) {
      setError(err.message || "No se pudo cargar la flota de vehículos.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!aviso) return undefined;
    const temporizador = setTimeout(() => setAviso(null), 4500);
    return () => clearTimeout(temporizador);
  }, [aviso]);

  const conteos = useMemo(
    () =>
      camiones.reduce(
        (acc, camion) => {
          if (acc[camion.estado] !== undefined) acc[camion.estado] += 1;
          return acc;
        },
        Object.fromEntries(ESTADOS.map((estado) => [estado.valor, 0]))
      ),
    [camiones]
  );

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    const lista = camiones.filter((camion) => {
      const coincideTexto =
        !texto ||
        [camion.patente, camion.motivo, camion.observaciones].some((valor) =>
          String(valor || "").toLowerCase().includes(texto)
        );
      const coincideEstado = !filtroEstado || camion.estado === filtroEstado;
      return coincideTexto && coincideEstado;
    });
    return [...lista].sort((a, b) => {
      if (orden === "estado") {
        const indiceA = ESTADOS.findIndex((estado) => estado.valor === a.estado);
        const indiceB = ESTADOS.findIndex((estado) => estado.valor === b.estado);
        if (indiceA !== indiceB) return indiceA - indiceB;
      }
      if (orden === "recientes") {
        return new Date(b.actualizado_en || 0) - new Date(a.actualizado_en || 0);
      }
      return String(a.patente).localeCompare(String(b.patente));
    });
  }, [camiones, busqueda, filtroEstado, orden]);

  const total = camiones.length;
  const hayFiltros = Boolean(busqueda.trim() || filtroEstado);
  const conFoto = camiones.filter((camion) => camion.foto_url).length;

  const limpiarFiltros = () => {
    setBusqueda("");
    setFiltroEstado("");
  };

  const abrirVehiculo = (camion) => {
    if (admin) setModal({ vehiculo: camion });
    else if (gustavo) setModal({ vehiculo: camion, soloFoto: true });
    else setModal({ vehiculo: camion, soloLectura: true });
  };

  const handleGuardado = (guardado, editando, soloFoto = false) => {
    setCamiones((actual) => {
      const siguiente = editando
        ? actual.map((camion) => (camion.id === guardado.id ? guardado : camion))
        : [...actual, guardado];
      return siguiente.sort((a, b) => String(a.patente).localeCompare(String(b.patente)));
    });
    setModal(null);
    setAviso(
      soloFoto
        ? `Foto del vehículo ${guardado.patente} actualizada.`
        : editando
          ? `Vehículo ${guardado.patente} actualizado correctamente.`
          : `Vehículo ${guardado.patente} agregado a la flota.`
    );
  };

  const handleFotoEliminada = (actualizado) => {
    setCamiones((actual) =>
      actual.map((camion) => (camion.id === actualizado.id ? actualizado : camion))
    );
    setAviso(`Foto del vehículo ${actualizado.patente} eliminada.`);
  };

  const handleEliminar = async () => {
    if (!porEliminar) return;
    setEliminando(true);
    setError(null);
    try {
      await eliminarCamion(porEliminar.id);
      setCamiones((actual) => actual.filter((camion) => camion.id !== porEliminar.id));
      setAviso(`Vehículo ${porEliminar.patente} eliminado.`);
      setPorEliminar(null);
    } catch (err) {
      setError(err.message || "No se pudo eliminar el vehículo.");
    } finally {
      setEliminando(false);
    }
  };

  const exportarCSV = () => {
    const columnas = ["Patente", "Estado", "Motivo", "Observaciones", "Activo", "Actualizado"];
    const filas = visibles.map((camion) => [
      camion.patente,
      ESTADO_INFO[camion.estado]?.etiqueta || camion.estado,
      camion.motivo || "",
      camion.observaciones || "",
      camion.activo ? "Sí" : "No",
      formatearFechaHora(camion.actualizado_en),
    ]);
    const escapar = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
    const contenido = [columnas, ...filas].map((fila) => fila.map(escapar).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + contenido], { type: "text/csv;charset=utf-8" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `vehiculos-${new Date().toISOString().slice(0, 10)}.csv`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="space-y-5">
      <section className={card + " p-5"}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--naranja-brillo)]">
              Flota de vehículos
            </p>
            <h2 className="mt-1 text-xl font-black text-[var(--texto)]">Vehículos</h2>
            <p className="text-xs text-[var(--texto-suave)]">
              Estado, panas y disponibilidad de cada unidad ·{" "}
              {total === 1 ? "1 vehículo registrado" : `${total} vehículos registrados`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={cargar} disabled={cargando} className={botonSuave} title="Actualizar listado">
              <GameIcon name="recargar" size={14} />
              {cargando ? "Actualizando..." : "Actualizar"}
            </button>
            {admin && (
              <button
                type="button"
                onClick={() => setModal({ vehiculo: null })}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)] transition hover:brightness-105"
              >
                <GameIcon name="crear" size={17} /> Nuevo vehículo
              </button>
            )}
          </div>
        </div>

        {!admin && (
          <p className="mt-4 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-[11px] font-semibold text-[var(--texto-suave)]">
            {gustavo
              ? "Puedes ver los detalles y actualizar o quitar fotos. Solo un administrador puede agregar, editar o eliminar unidades."
              : "Puedes consultar el detalle de cada unidad. Solo un administrador puede agregar, editar o eliminar vehículos."}
          </p>
        )}
      </section>

      {aviso && (
        <p className="rounded-xl border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm font-semibold text-green-500" role="status">
          {aviso}
        </p>
      )}

      {error && (
        <div
          className="flex items-center gap-2 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm font-semibold text-[var(--peligro)]"
          role="alert"
        >
          <GameIcon name="alerta" size={18} /> {error}
        </div>
      )}

      {cargando ? (
        <LoadingSkeleton lineas={4} />
      ) : total === 0 ? (
        <EmptyState
          icono="camion"
          titulo="Aún no hay vehículos registrados"
          mensaje="Agrega la primera unidad para controlar su estado y sus panas."
          accion={
            admin ? (
              <button
                type="button"
                onClick={() => setModal({ vehiculo: null })}
                className="rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white"
              >
                Agregar vehículo
              </button>
            ) : null
          }
        />
      ) : (
        <>
          <ResumenDisponibilidad
            conteos={conteos}
            total={total}
            filtro={filtroEstado}
            onFiltrar={setFiltroEstado}
            reduce={reduce}
          />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icono="camion" etiqueta="Flota total" valor={total} nota="Unidades registradas" />
            <StatCard
              icono="check"
              etiqueta="Operativos"
              valor={conteos.OPERATIVO}
              nota="Disponibles para operar"
              color="rgba(34,197,94,.2)"
              fondo="rgba(34,197,94,.12)"
              textoColor="#22C55E"
            />
            <StatCard
              icono="alerta"
              etiqueta="En pana"
              valor={conteos.PANA}
              nota="Requieren revisión"
              color="rgba(239,68,68,.2)"
              fondo="rgba(239,68,68,.12)"
              textoColor="#EF4444"
            />
            <StatCard
              icono="llave"
              etiqueta="En taller"
              valor={conteos.MANTENIMIENTO + conteos.FUERA_SERVICIO}
              nota="Mantenimiento o fuera de servicio"
              color="rgba(245,158,11,.2)"
              fondo="rgba(245,158,11,.12)"
              textoColor="#F59E0B"
            />
          </div>

          <section className={card + " p-4"}>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {[{ valor: "", etiqueta: "Todos", cuenta: total }, ...ESTADOS.map((estado) => ({ valor: estado.valor, etiqueta: estado.etiqueta, cuenta: conteos[estado.valor] }))].map((opcion) => (
                  <button
                    key={opcion.valor || "todos"}
                    type="button"
                    onClick={() => setFiltroEstado(opcion.valor)}
                    aria-pressed={filtroEstado === opcion.valor}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      filtroEstado === opcion.valor
                        ? "border-[var(--borde-fuerte)] bg-[var(--superficie)] text-[var(--naranja-brillo)]"
                        : "border-transparent text-[var(--texto-suave)] hover:bg-[var(--superficie)] hover:text-[var(--texto)]"
                    }`}
                  >
                    {opcion.etiqueta}
                    <span className="tabular-nums opacity-70">{opcion.cuenta}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="relative flex items-center">
                  <GameIcon name="buscar" size={15} className="pointer-events-none absolute left-3 text-[var(--texto-suave)]" />
                  <input
                    type="text"
                    aria-label="Buscar vehículo por patente, motivo u observación"
                    value={busqueda}
                    onChange={(evento) => setBusqueda(evento.target.value)}
                    placeholder="Buscar patente, motivo..."
                    className="w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] py-2 pl-9 pr-8 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)] sm:w-64"
                  />
                  {busqueda && (
                    <button
                      type="button"
                      onClick={() => setBusqueda("")}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 rounded-lg p-1 text-[var(--texto-suave)] hover:text-[var(--texto)]"
                    >
                      <GameIcon name="close" size={13} />
                    </button>
                  )}
                </label>

                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--texto-suave)]">
                  <GameIcon name="filtro" size={14} />
                  <select
                    aria-label="Ordenar vehículos"
                    value={orden}
                    onChange={(evento) => setOrden(evento.target.value)}
                    className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
                  >
                    {ORDENES.map((opcion) => (
                      <option key={opcion.valor} value={opcion.valor}>
                        {opcion.etiqueta}
                      </option>
                    ))}
                  </select>
                </label>

                {hayFiltros && (
                  <button type="button" onClick={limpiarFiltros} className={botonSuave}>
                    <GameIcon name="close" size={13} /> Limpiar filtros
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className={card + " p-5"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[var(--texto)]">Listado de vehículos</h2>
                <p className="text-xs text-[var(--texto-suave)]">
                  {visibles.length} de {total} unidades visibles · {conFoto} con foto
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={exportarCSV} disabled={visibles.length === 0} className={`${botonSuave} disabled:opacity-50`}>
                  <GameIcon name="descargar" size={13} /> Exportar CSV
                </button>
                <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
                  {[
                    { id: "tabla", etiqueta: "Tabla", icono: "tabla" },
                    { id: "galeria", etiqueta: "Galería", icono: "galeria" },
                  ].map((modo) => (
                    <button
                      key={modo.id}
                      type="button"
                      onClick={() => setVista(modo.id)}
                      aria-pressed={vista === modo.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                        vista === modo.id
                          ? "bg-[var(--degradado-naranja)] text-white"
                          : "text-[var(--texto-suave)] hover:text-[var(--texto)]"
                      }`}
                    >
                      <GameIcon name={modo.icono} size={13} /> {modo.etiqueta}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {visibles.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icono="buscar"
                  titulo="Sin resultados"
                  mensaje="No hay vehículos que coincidan con la búsqueda o el filtro seleccionado."
                  accion={
                    <button type="button" onClick={limpiarFiltros} className={botonSuave}>
                      Limpiar filtros
                    </button>
                  }
                />
              </div>
            ) : vista === "tabla" ? (
              <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                    <tr>
                      <th className="px-4 py-3">Foto</th>
                      <th className="px-3 py-3">Patente</th>
                      <th className="px-3 py-3">Estado</th>
                      <th className="px-3 py-3">Motivo</th>
                      <th className="px-3 py-3">Observaciones</th>
                      <th className="px-3 py-3">Actualizado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--borde)]">
                    {visibles.map((camion) => (
                      <motion.tr
                        key={camion.id}
                        initial={reduce ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.18 }}
                        className="hover:bg-[var(--superficie)]"
                      >
                        <td className="px-4 py-2">
                          <MiniFoto
                            vehiculo={camion}
                            onClick={camion.foto_url ? () => setFotoGrande(camion) : undefined}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => abrirVehiculo(camion)}
                            title="Ver detalles del vehículo"
                            className="font-black tracking-wide text-[var(--texto)] hover:text-[var(--naranja-brillo)]"
                          >
                            {camion.patente}
                          </button>
                          {!camion.activo && (
                            <span className="ml-2 rounded-full bg-[var(--superficie)] px-2 py-0.5 text-[10px] font-bold text-[var(--texto-suave)]">
                              Inactivo
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <EstadoBadge estado={camion.estado} />
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold text-[var(--texto)]">
                          {camion.motivo || <span className="text-[var(--texto-suave)]">—</span>}
                        </td>
                        <td className="max-w-[220px] px-3 py-3 text-xs text-[var(--texto-suave)]">
                          {camion.observaciones || "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-[11px] text-[var(--texto-suave)]">
                          {formatearFechaHora(camion.actualizado_en)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => abrirVehiculo(camion)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--borde)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
                            >
                              <GameIcon name={admin ? "lapiz" : gustavo ? "camara" : "ojo"} size={12} />
                              {admin ? "Editar" : gustavo ? "Foto" : "Ver"}
                            </button>
                            {admin && (
                              <button
                                type="button"
                                onClick={() => setPorEliminar(camion)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--peligro)]/40 px-2.5 py-1.5 text-[11px] font-bold text-[var(--peligro)] hover:bg-[var(--peligro)]/10"
                              >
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
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibles.map((camion) => (
                  <motion.article
                    key={camion.id}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] shadow-[var(--sombra-suave)]"
                  >
                    <div className="relative bg-[var(--superficie)]">
                      {camion.foto_url ? (
                        <button
                          type="button"
                          onClick={() => setFotoGrande(camion)}
                          aria-label={`Ver foto del vehículo ${camion.patente}`}
                          className="relative block h-36 w-full overflow-hidden"
                        >
                          <img
                            src={camion.foto_url}
                            alt={`Vehículo ${camion.patente}`}
                            className="h-full w-full object-cover transition hover:scale-105"
                          />
                          <span className="absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white">
                            <GameIcon name="ojo" size={14} />
                          </span>
                        </button>
                      ) : (
                        <div className="grid h-36 place-items-center text-[var(--texto-suave)]">
                          <div className="text-center">
                            <GameIcon name="camion" size={40} className="mx-auto opacity-60" />
                            <span className="mt-1 block text-[10px] font-bold uppercase tracking-wider">Sin foto</span>
                          </div>
                        </div>
                      )}
                      <span className="absolute right-2 top-2">
                        <EstadoBadge estado={camion.estado} />
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => abrirVehiculo(camion)}
                          className="text-base font-black tracking-wide text-[var(--texto)] hover:text-[var(--naranja-brillo)]"
                        >
                          {camion.patente}
                        </button>
                        {!camion.activo && (
                          <span className="rounded-full bg-[var(--superficie)] px-2 py-0.5 text-[10px] font-bold text-[var(--texto-suave)]">
                            Inactivo
                          </span>
                        )}
                      </div>
                      <p className="mt-1 min-h-[32px] text-xs font-semibold text-[var(--texto-suave)]">
                        {camion.motivo || "Sin novedades reportadas"}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[var(--texto-suave)]" title={camion.observaciones || ""}>
                        {camion.observaciones || formatearFechaHora(camion.actualizado_en)}
                      </p>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => abrirVehiculo(camion)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--borde)] px-2.5 py-2 text-[11px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
                        >
                          <GameIcon name={admin ? "lapiz" : gustavo ? "camara" : "ojo"} size={13} />
                          {admin ? "Editar" : gustavo ? "Subir foto" : "Ver detalles"}
                        </button>
                        {admin && (
                          <button
                            type="button"
                            onClick={() => setPorEliminar(camion)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--peligro)]/40 px-2.5 py-2 text-[11px] font-bold text-[var(--peligro)] hover:bg-[var(--peligro)]/10"
                          >
                            <GameIcon name="basura" size={13} /> Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {modal && (
        <VehiculoModal
          vehiculo={modal.vehiculo}
          soloFoto={Boolean(modal.soloFoto)}
          soloLectura={Boolean(modal.soloLectura)}
          onClose={() => setModal(null)}
          onGuardado={handleGuardado}
          onFotoEliminada={handleFotoEliminada}
        />
      )}

      {porEliminar && (
        <ConfirmarEliminar
          vehiculo={porEliminar}
          eliminando={eliminando}
          onClose={() => setPorEliminar(null)}
          onConfirmar={handleEliminar}
        />
      )}

      {fotoGrande && <FotoGrande vehiculo={fotoGrande} onClose={() => setFotoGrande(null)} />}
    </div>
  );
}
