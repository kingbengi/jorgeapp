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
  "w-full rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]";

const ESTADOS = [
  { valor: "OPERATIVO", etiqueta: "Operativo", color: "#22C55E", fondo: "rgba(34,197,94,0.12)" },
  { valor: "PANA", etiqueta: "Pana", color: "#EF4444", fondo: "rgba(239,68,68,0.12)" },
  { valor: "MANTENIMIENTO", etiqueta: "Mantenimiento", color: "#F59E0B", fondo: "rgba(245,158,11,0.14)" },
  { valor: "FUERA_SERVICIO", etiqueta: "Fuera de servicio", color: "#94A3B8", fondo: "rgba(148,163,184,0.16)" },
];

const ESTADO_INFO = Object.fromEntries(ESTADOS.map((estado) => [estado.valor, estado]));
const MAX_FOTO_BYTES = 5 * 1024 * 1024;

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

function MiniFoto({ camion, className = "h-11 w-14" }) {
  const url = camion?.foto_url || null;
  return (
    <span
      className={`grid ${className} shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--borde)] bg-[var(--superficie)]`}
    >
      {url ? (
        <img src={url} alt={`Camión ${camion.patente}`} className="h-full w-full object-cover" />
      ) : (
        <GameIcon name="camion" size={18} className="text-[var(--texto-suave)]" />
      )}
    </span>
  );
}

function CamionModal({ camion, onClose, onGuardado, onFotoEliminada, soloFoto = false }) {
  const editando = Boolean(camion);
  const [form, setForm] = useState({
    patente: camion?.patente || "",
    estado: camion?.estado || "OPERATIVO",
    motivo: camion?.motivo || "",
    observaciones: camion?.observaciones || "",
    activo: camion?.activo ?? true,
  });
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [fotoActual, setFotoActual] = useState(camion?.foto_url || null);
  const [quitandoFoto, setQuitandoFoto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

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
  };

  const quitarFoto = async () => {
    setError(null);
    if (!editando) {
      setFotoFile(null);
      setFotoActual(null);
      return;
    }
    setQuitandoFoto(true);
    try {
      const actualizado = await eliminarFotoCamion(camion.id);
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
    setGuardando(true);
    setError(null);
    if (soloFoto) {
      if (!fotoFile) {
        setError("Selecciona una foto para guardar.");
        setGuardando(false);
        return;
      }
      try {
        const guardado = await subirFotoCamion(camion.id, fotoFile);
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
      setError("Indica el motivo de la pana del camión.");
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
        ? await actualizarCamion(camion.id, datos)
        : await crearCamion(datos);
      onGuardado(guardado, editando);
    } catch (err) {
      setError(err.message || "No se pudo guardar el camión.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camion-modal-titulo"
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
              {soloFoto ? "Fotos de la flota" : "Flota"}
            </p>
            <h2 id="camion-modal-titulo" className="mt-1 text-lg font-black text-[var(--texto)]">
              {soloFoto
                ? `Foto del camión ${camion.patente}`
                : editando
                  ? `Editar camión ${camion.patente}`
                  : "Agregar camión"}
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

        {soloFoto && (
          <p className="mb-3 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-[11px] font-semibold text-[var(--texto-suave)]">
            Puedes actualizar o quitar la foto. Los demás datos del camión los administra un administrador.
          </p>
        )}

        <div className="mb-4 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--borde)] bg-[var(--fondo-2)]">
              {fotoPreview || fotoActual ? (
                <img
                  src={fotoPreview || fotoActual}
                  alt="Vista previa del camión"
                  className="h-full w-full object-cover"
                />
              ) : (
                <GameIcon name="camion" size={28} className="text-[var(--texto-suave)]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--texto)]">Foto del camión</p>
              <p className="text-[11px] text-[var(--texto-suave)]">JPG, PNG o WebP · máximo 5 MB</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--borde-fuerte)] px-3 py-1.5 text-[11px] font-bold text-[var(--naranja-brillo)] hover:bg-[var(--degradado-naranja-suave)]">
                  <GameIcon name="camara" size={14} />
                  {fotoActual || fotoFile ? "Cambiar foto" : "Agregar foto"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={seleccionarFoto}
                    aria-label="Foto del camión"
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
              {fotoFile && (
                <p className="mt-1 truncate text-[10px] text-[var(--texto-suave)]">{fotoFile.name}</p>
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
              required
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)]">
            Estado
            <select
              className={campo}
              value={form.estado}
              onChange={(evento) => actualizar("estado", evento.target.value)}
            >
              {ESTADOS.map((estado) => (
                <option key={estado.valor} value={estado.valor}>
                  {estado.etiqueta}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)] sm:col-span-2">
            Motivo {form.estado === "PANA" ? "*" : "(opcional)"}
            <input
              className={campo}
              value={form.motivo}
              onChange={(evento) => actualizar("motivo", evento.target.value)}
              placeholder="Ej: PANA TEMPERATURA"
              maxLength={255}
              disabled={form.estado === "OPERATIVO"}
              required={form.estado === "PANA"}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[11px] font-bold text-[var(--texto-suave)] sm:col-span-2">
            Observaciones
            <textarea
              className={`${campo} min-h-[76px] resize-y`}
              value={form.observaciones}
              onChange={(evento) => actualizar("observaciones", evento.target.value)}
              placeholder="Detalles adicionales del camión"
            />
          </label>
        </div>

        <label className="mt-3 flex items-center gap-2 text-xs font-bold text-[var(--texto-suave)]">
          <input
            type="checkbox"
            checked={form.activo}
            onChange={(evento) => actualizar("activo", evento.target.checked)}
            className="h-4 w-4 accent-[var(--naranja)]"
          />
          Camión activo en la flota
        </label>
          </>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--borde)] px-4 py-2.5 text-sm font-bold text-[var(--texto)] hover:border-[var(--borde-fuerte)]"
          >
            Cancelar
          </button>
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
                  : "Agregar camión"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmarEliminar({ camion, onClose, onConfirmar, eliminando }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camion-eliminar-titulo"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--borde-fuerte)] bg-[var(--tarjeta)] p-5 shadow-[var(--sombra)]">
        <h2 id="camion-eliminar-titulo" className="text-lg font-black text-[var(--texto)]">
          Eliminar camión
        </h2>
        <p className="mt-2 text-sm text-[var(--texto-suave)]">
          ¿Seguro que quieres eliminar el camión <strong className="text-[var(--texto)]">{camion.patente}</strong>?
          Esta acción queda registrada en auditoría.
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

export default function Flota({ usuario }) {
  const reduce = useReducedMotion();
  const admin = esAdmin(usuario);
  const gustavo = esGustavo(usuario);
  const puedeFotos = admin || gustavo;
  const [camiones, setCamiones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [vista, setVista] = useState("tabla");
  const [modal, setModal] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await listarCamiones();
      const lista = Array.isArray(data) ? data : data?.results ?? [];
      setCamiones(lista);
    } catch (err) {
      setError(err.message || "No se pudo cargar la flota de camiones.");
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

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return camiones.filter((camion) => {
      const coincideTexto = !texto || camion.patente.toLowerCase().includes(texto);
      const coincideEstado = !filtroEstado || camion.estado === filtroEstado;
      return coincideTexto && coincideEstado;
    });
  }, [camiones, busqueda, filtroEstado]);

  const operativos = camiones.filter((camion) => camion.estado === "OPERATIVO").length;
  const enPana = camiones.filter((camion) => camion.estado === "PANA").length;
  const otros = camiones.filter(
    (camion) => camion.estado === "MANTENIMIENTO" || camion.estado === "FUERA_SERVICIO"
  ).length;

  const handleGuardado = (guardado, editando, soloFoto = false) => {
    setCamiones((actual) => {
      const siguiente = editando
        ? actual.map((camion) => (camion.id === guardado.id ? guardado : camion))
        : [...actual, guardado];
      return siguiente.sort((a, b) => a.patente.localeCompare(b.patente));
    });
    setModal(null);
    setAviso(
      soloFoto
        ? `Foto del camión ${guardado.patente} actualizada.`
        : editando
          ? `Camión ${guardado.patente} actualizado correctamente.`
          : `Camión ${guardado.patente} agregado a la flota.`
    );
  };

  const handleFotoEliminada = (actualizado) => {
    setCamiones((actual) =>
      actual.map((camion) => (camion.id === actualizado.id ? actualizado : camion))
    );
    setAviso(`Foto del camión ${actualizado.patente} eliminada.`);
  };

  const handleEliminar = async () => {
    if (!porEliminar) return;
    setEliminando(true);
    setError(null);
    try {
      await eliminarCamion(porEliminar.id);
      setCamiones((actual) => actual.filter((camion) => camion.id !== porEliminar.id));
      setAviso(`Camión ${porEliminar.patente} eliminado.`);
      setPorEliminar(null);
    } catch (err) {
      setError(err.message || "No se pudo eliminar el camión.");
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
              Flota operativa
            </p>
            <h2 className="mt-1 text-xl font-black text-[var(--texto)]">Camiones</h2>
            <p className="text-xs text-[var(--texto-suave)]">
              Estado, pana y disponibilidad de cada unidad · {camiones.length} camión(es) registrado(s)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[11px] font-bold text-[var(--texto-suave)]">
              <GameIcon name="filtro" size={14} />
              <select
                aria-label="Filtrar camiones por estado"
                value={filtroEstado}
                onChange={(evento) => setFiltroEstado(evento.target.value)}
                className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
              >
                <option value="">Todos los estados</option>
                {ESTADOS.map((estado) => (
                  <option key={estado.valor} value={estado.valor}>
                    {estado.etiqueta}
                  </option>
                ))}
              </select>
            </label>

            <input
              type="search"
              aria-label="Buscar camión por patente"
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              placeholder="Buscar patente..."
              className="w-44 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-sm font-semibold text-[var(--texto)] outline-none focus:border-[var(--borde-fuerte)]"
            />

            {admin && (
              <button
                type="button"
                onClick={() => setModal({ camion: null })}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--degradado-naranja)] px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_18px_rgba(255,121,0,0.22)] transition hover:brightness-105"
              >
                <GameIcon name="camion" size={17} /> Nuevo camión
              </button>
            )}
          </div>
        </div>

        {!admin && (
          <p className="mt-4 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-3 py-2 text-[11px] font-semibold text-[var(--texto-suave)]">
            {gustavo
              ? "Puedes subir y quitar fotos de los camiones. Solo un administrador puede agregar, editar o eliminar unidades."
              : "Solo un administrador puede agregar, editar o eliminar camiones. Puedes consultar la flota completa."}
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
      ) : camiones.length === 0 ? (
        <EmptyState
          icono="camion"
          titulo="Aún no hay camiones registrados"
          mensaje="Agrega la primera unidad para controlar su estado y sus panas."
          accion={
            admin ? (
              <button
                type="button"
                onClick={() => setModal({ camion: null })}
                className="rounded-xl bg-[var(--degradado-naranja)] px-5 py-2.5 text-sm font-bold text-white"
              >
                Agregar camión
              </button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icono="camion" etiqueta="Flota total" valor={camiones.length} nota="Unidades registradas" />
            <StatCard
              icono="check"
              etiqueta="Operativos"
              valor={operativos}
              nota="Disponibles para operar"
              color="rgba(34,197,94,.2)"
              fondo="rgba(34,197,94,.12)"
              textoColor="#22C55E"
            />
            <StatCard
              icono="alerta"
              etiqueta="En pana"
              valor={enPana}
              nota="Requieren revisión"
              color="rgba(239,68,68,.2)"
              fondo="rgba(239,68,68,.12)"
              textoColor="#EF4444"
            />
            <StatCard
              icono="llave"
              etiqueta="Mantenimiento"
              valor={otros}
              nota="Mantenimiento o fuera de servicio"
              color="rgba(245,158,11,.2)"
              fondo="rgba(245,158,11,.12)"
              textoColor="#F59E0B"
            />
          </div>

          <section className={card + " p-5"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[var(--texto)]">Listado de camiones</h2>
                <p className="text-xs text-[var(--texto-suave)]">
                  {visibles.length} de {camiones.length} unidades visibles ·{" "}
                  {camiones.filter((camion) => camion.foto_url).length} con foto
                </p>
              </div>
              <div className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1">
                {[
                  { id: "tabla", etiqueta: "Tabla", icono: "filtro" },
                  { id: "galeria", etiqueta: "Galería", icono: "camara" },
                ].map((modo) => (
                  <button
                    key={modo.id}
                    type="button"
                    onClick={() => setVista(modo.id)}
                    aria-pressed={vista === modo.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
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

            {visibles.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icono="camion"
                  titulo="Sin resultados"
                  mensaje="No hay camiones que coincidan con la búsqueda o el filtro seleccionado."
                />
              </div>
            ) : vista === "tabla" ? (
              <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--borde)]">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="bg-[var(--superficie)] text-[10px] uppercase tracking-wider text-[var(--texto-suave)]">
                    <tr>
                      <th className="px-4 py-3">Foto</th>
                      <th className="px-3 py-3">Patente</th>
                      <th className="px-3 py-3">Estado</th>
                      <th className="px-3 py-3">Motivo</th>
                      <th className="px-3 py-3">Observaciones</th>
                      <th className="px-3 py-3">Actualizado</th>
                      {puedeFotos && <th className="px-4 py-3 text-right">Acciones</th>}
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
                          <MiniFoto camion={camion} />
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-black tracking-wide text-[var(--texto)]">{camion.patente}</span>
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
                        <td className="max-w-[240px] px-3 py-3 text-xs text-[var(--texto-suave)]">
                          {camion.observaciones || "—"}
                        </td>
                        <td className="px-3 py-3 text-[11px] text-[var(--texto-suave)]">
                          {formatearFechaHora(camion.actualizado_en)}
                        </td>
                        {puedeFotos && (
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setModal(
                                    admin ? { camion } : { camion, soloFoto: true }
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--borde)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
                              >
                                <GameIcon name={admin ? "lapiz" : "camara"} size={12} />
                                {admin ? "Editar" : "Foto"}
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
                        )}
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
                    <div className="relative h-36 bg-[var(--superficie)]">
                      {camion.foto_url ? (
                        <img
                          src={camion.foto_url}
                          alt={`Camión ${camion.patente}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full place-items-center text-[var(--texto-suave)]">
                          <GameIcon name="camion" size={44} />
                        </div>
                      )}
                      <span className="absolute right-2 top-2">
                        <EstadoBadge estado={camion.estado} />
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-black tracking-wide text-[var(--texto)]">{camion.patente}</h3>
                        {!camion.activo && (
                          <span className="rounded-full bg-[var(--superficie)] px-2 py-0.5 text-[10px] font-bold text-[var(--texto-suave)]">
                            Inactivo
                          </span>
                        )}
                      </div>
                      <p className="mt-1 min-h-[32px] text-xs font-semibold text-[var(--texto-suave)]">
                        {camion.motivo || "Sin novedades reportadas"}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[var(--texto-suave)]">
                        {camion.observaciones || formatearFechaHora(camion.actualizado_en)}
                      </p>
                      {puedeFotos && (
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setModal(admin ? { camion } : { camion, soloFoto: true })
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--borde)] px-2.5 py-2 text-[11px] font-bold text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
                          >
                            <GameIcon name="camara" size={13} />
                            {admin ? "Foto / editar" : "Subir foto"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPorEliminar(camion)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--peligro)]/40 px-2.5 py-2 text-[11px] font-bold text-[var(--peligro)] hover:bg-[var(--peligro)]/10"
                          >
                            <GameIcon name="basura" size={13} /> Eliminar
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {modal && (
        <CamionModal
          camion={modal.camion}
          soloFoto={Boolean(modal.soloFoto)}
          onClose={() => setModal(null)}
          onGuardado={handleGuardado}
          onFotoEliminada={handleFotoEliminada}
        />
      )}

      {porEliminar && (
        <ConfirmarEliminar
          camion={porEliminar}
          eliminando={eliminando}
          onClose={() => setPorEliminar(null)}
          onConfirmar={handleEliminar}
        />
      )}
    </div>
  );
}
