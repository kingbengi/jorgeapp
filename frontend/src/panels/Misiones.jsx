import { useState } from "react";
import { crearMision } from "../api";
import Icon from "../components/game/Icon";
import { EmptyState, LoadingSkeleton, MissionCard } from "../components/game/Basicos";
import { esAdmin, progresoMision } from "../game/config";

const FILTROS = [
  { id: "", etiqueta: "Todas" },
  { id: "DIARIA", etiqueta: "Diarias" },
  { id: "SEMANAL", etiqueta: "Semanales" },
  { id: "UNICA", etiqueta: "Únicas" },
];

const MISION_VACIA = {
  clave: "",
  titulo: "",
  descripcion: "",
  frecuencia: "DIARIA",
  metrica: "REGISTROS",
  objetivo: 1,
  recompensa_xp: 10,
  recompensa_monedas: 5,
  activa: true,
};

export default function Misiones({ datos, usuario, cargando, error, onRecargar }) {
  const [filtro, setFiltro] = useState("");
  const [mostrarForm, setMostrarForm] = useState(false);
  const [nuevaMision, setNuevaMision] = useState(MISION_VACIA);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [errorForm, setErrorForm] = useState(null);

  if (cargando) return <LoadingSkeleton lineas={4} />;
  if (error) return <EmptyState icono="alerta" titulo="No se pudieron cargar las misiones" mensaje={error} />;

  const admin = esAdmin(usuario);
  const eventos = datos.eventos || [];
  const conProgreso = (datos.misiones || []).map((m) => ({
    ...m,
    progreso:
      m.actual !== undefined
        ? { actual: m.actual, objetivo: m.objetivo, completo: m.completada, periodo: m.periodo }
        : progresoMision(m, eventos),
  }));
  const misiones = conProgreso.filter((m) => !filtro || m.frecuencia === filtro);
  const completadas = conProgreso.filter((m) => m.progreso.completo).length;

  const actualizar = (campo, valor) => {
    setNuevaMision((actual) => ({ ...actual, [campo]: valor }));
  };

  const guardarMision = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setErrorForm(null);
    setAviso(null);
    try {
      await crearMision({
        ...nuevaMision,
        clave: nuevaMision.clave.trim(),
        titulo: nuevaMision.titulo.trim(),
        descripcion: nuevaMision.descripcion.trim(),
        objetivo: Number(nuevaMision.objetivo),
        recompensa_xp: Number(nuevaMision.recompensa_xp),
        recompensa_monedas: Number(nuevaMision.recompensa_monedas),
      });
      setNuevaMision(MISION_VACIA);
      setMostrarForm(false);
      setAviso("Misión creada correctamente.");
      await onRecargar?.();
    } catch (err) {
      setErrorForm(err.message || "No se pudo crear la misión.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <div className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Centro de misiones</h2>
            <span className="jg-panel__sub">Actividades vinculadas a operaciones verificadas</span>
          </div>
          <div className="jg-row" style={{ gap: 8 }}>
            <span className="jg-chip jg-chip--exito"><Icon name="check" size={13} /> {completadas} completadas</span>
            {admin && (
              <button type="button" className="jg-btn" onClick={() => setMostrarForm((v) => !v)}>
                <Icon name={mostrarForm ? "close" : "mas"} size={16} />
                {mostrarForm ? "Cancelar" : "Agregar misión"}
              </button>
            )}
          </div>
        </div>
        <div className="jg-row">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              className={`jg-chip${filtro === f.id ? " jg-chip--oro" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => setFiltro(f.id)}
            >
              {f.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {aviso && <p className="jg-aviso" style={{ marginBottom: 20 }}>{aviso}</p>}

      {admin && mostrarForm && (
        <form className="jg-card jg-panel" onSubmit={guardarMision} style={{ marginBottom: 20 }}>
          <div className="jg-panel__head">
            <div>
              <h2>Nueva misión</h2>
              <span className="jg-panel__sub">Configura una misión real para el sistema de gamificación</span>
            </div>
          </div>
          {errorForm && <p className="jg-aviso jg-aviso--error" style={{ marginBottom: 12 }}>{errorForm}</p>}
          <div className="jg-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <label className="jg-field">
              <span>Clave</span>
              <input className="jg-input" value={nuevaMision.clave} onChange={(e) => actualizar("clave", e.target.value)} placeholder="ej: movimientos_diarios" required />
            </label>
            <label className="jg-field">
              <span>Título</span>
              <input className="jg-input" value={nuevaMision.titulo} onChange={(e) => actualizar("titulo", e.target.value)} required />
            </label>
            <label className="jg-field" style={{ gridColumn: "1 / -1" }}>
              <span>Descripción</span>
              <textarea className="jg-input" value={nuevaMision.descripcion} onChange={(e) => actualizar("descripcion", e.target.value)} rows={2} required />
            </label>
            <label className="jg-field">
              <span>Frecuencia</span>
              <select className="jg-input" value={nuevaMision.frecuencia} onChange={(e) => actualizar("frecuencia", e.target.value)}>
                <option value="DIARIA">Diaria</option>
                <option value="SEMANAL">Semanal</option>
                <option value="UNICA">Única</option>
              </select>
            </label>
            <label className="jg-field">
              <span>Métrica</span>
              <select className="jg-input" value={nuevaMision.metrica} onChange={(e) => actualizar("metrica", e.target.value)}>
                <option value="REGISTROS">Registros de movimientos</option>
                <option value="XP">Experiencia ganada</option>
                <option value="INGRESOS">Ingresos registrados</option>
                <option value="SALIDAS">Salidas registradas</option>
                <option value="INVENTARIO_INICIAL">Inventario inicial registrado</option>
                <option value="CONTEO_BODEGA">Conteo de bodega</option>
                <option value="ASISTENCIA">Reporte de asistencia diario</option>
                <option value="CAMIONES">Recarga y descarga de camiones</option>
                <option value="FOTO_PERFIL">Foto de perfil agregada</option>
                <option value="FOTO_CAMION">Foto de camión subida</option>
              </select>
            </label>
            <label className="jg-field">
              <span>Objetivo</span>
              <input className="jg-input" type="number" min="1" value={nuevaMision.objetivo} onChange={(e) => actualizar("objetivo", e.target.value)} required />
            </label>
            <label className="jg-field">
              <span>Recompensa XP</span>
              <input className="jg-input" type="number" min="0" value={nuevaMision.recompensa_xp} onChange={(e) => actualizar("recompensa_xp", e.target.value)} required />
            </label>
            <label className="jg-field">
              <span>Recompensa PJG</span>
              <input className="jg-input" type="number" min="0" value={nuevaMision.recompensa_monedas} onChange={(e) => actualizar("recompensa_monedas", e.target.value)} required />
            </label>
            <label className="jg-field" style={{ justifyContent: "flex-end" }}>
              <span>Activa</span>
              <span className="jg-row" style={{ gap: 8 }}>
                <input type="checkbox" checked={nuevaMision.activa} onChange={(e) => actualizar("activa", e.target.checked)} />
                <small className="jg-muted">Visible para los usuarios</small>
              </span>
            </label>
          </div>
          <div className="jg-row" style={{ marginTop: 16, justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="jg-btn jg-btn--ghost" onClick={() => setMostrarForm(false)}>Cancelar</button>
            <button type="submit" className="jg-btn" disabled={guardando}>
              {guardando ? "Guardando..." : "Crear misión"}
            </button>
          </div>
        </form>
      )}

      {misiones.length ? (
        <div className="jg-grid jg-grid--cards">
          {misiones.map((mision) => <MissionCard key={mision.id} mision={mision} progreso={mision.progreso} />)}
        </div>
      ) : (
        <EmptyState
          icono="objetivo"
          titulo="No hay misiones en esta categoría"
          mensaje={admin ? "Crea la primera misión con el botón «Agregar misión»." : "El catálogo actual solo contiene misiones diarias y semanales configuradas desde administración."}
        />
      )}

      <div className="jg-card jg-panel" style={{ marginTop: 20 }}>
        <p className="jg-section-title">Categorías pendientes</p>
        <p className="jg-muted" style={{ fontSize: "0.82rem" }}>
          No existe configuración de misiones mensuales, especiales, de equipo, de capacitación ni de
          seguridad en el sistema actual. No se muestran datos inventados; estas categorías quedan
          documentadas como pendientes de habilitación en el panel de administración.
        </p>
      </div>
    </>
  );
}
