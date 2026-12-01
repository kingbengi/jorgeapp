import { useCallback, useEffect, useMemo, useState } from "react";
import {
  completarLeccion,
  crearCurso,
  crearLeccion,
  crearPregunta,
  evaluarCurso,
  inscribirseCurso,
  listarCursos,
  misCertificados,
  obtenerCurso,
  resumenCapacitaciones,
} from "../api";
import Icon from "./game/Icon";
import { EmptyState, LoadingSkeleton, StatCard } from "./game/Basicos";
import { esAdmin, formatearFecha } from "../game/config";

const CATEGORIAS = [
  { value: "SEGURIDAD", label: "Seguridad" },
  { value: "OPERACION", label: "Operación" },
  { value: "MECANICA", label: "Mecánica" },
  { value: "OTROS", label: "Otros" },
];

const CURSO_VACIO = {
  titulo: "",
  descripcion: "",
  categoria: "SEGURIDAD",
  nivel_requerido: "",
  duracion_estimada: "",
  nota_minima: 60,
  recompensa_xp: 10,
  recompensa_pjg: 2,
};
const LECCION_VACIA = { titulo: "", contenido: "", url: "", orden: 0 };
const PREGUNTA_VACIA = { enunciado: "", opciones: "A) Sí\nB) No", respuesta_correcta: "A", orden: 0 };

function normalizarLista(respuesta) {
  return respuesta?.results ?? respuesta ?? [];
}

function estadoCurso(curso) {
  if (curso.completado) return "completado";
  if (curso.inscrito) return "en_curso";
  return "disponible";
}

function etiquetaEstado(curso) {
  if (curso.completado) return "Completado";
  if (curso.inscrito) return "En curso";
  return "Disponible";
}

function claseEstado(curso) {
  if (curso.completado) return "jg-chip jg-chip--exito";
  if (curso.inscrito) return "jg-chip jg-chip--xp";
  return "jg-chip";
}

export default function CapacitacionesPanel({ usuario }) {
  const admin = esAdmin(usuario);
  const [cursos, setCursos] = useState([]);
  const [resumen, setResumen] = useState(null);
  const [certificados, setCertificados] = useState([]);
  const [detalle, setDetalle] = useState(null);
  const [respuestas, setRespuestas] = useState({});
  const [mensaje, setMensaje] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [formCurso, setFormCurso] = useState(CURSO_VACIO);
  const [formLeccion, setFormLeccion] = useState(LECCION_VACIA);
  const [formPregunta, setFormPregunta] = useState(PREGUNTA_VACIA);
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [lista, res, certs] = await Promise.all([
        listarCursos(admin ? { todos: "1" } : {}),
        resumenCapacitaciones(),
        misCertificados(),
      ]);
      setCursos(normalizarLista(lista));
      setResumen(res);
      setCertificados(normalizarLista(certs));
    } catch (err) {
      setError(err.message || "No se pudo cargar las capacitaciones.");
    } finally {
      setCargando(false);
    }
  }, [admin]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!mensaje) return undefined;
    const id = setTimeout(() => setMensaje(null), 4500);
    return () => clearTimeout(id);
  }, [mensaje]);

  const recargarDetalle = useCallback(
    async (id) => {
      const data = await obtenerCurso(id, admin);
      setDetalle(data);
      setRespuestas({});
      return data;
    },
    [admin]
  );

  const abrirCurso = async (id) => {
    try {
      setError(null);
      setCargandoDetalle(true);
      await recargarDetalle(id);
    } catch (err) {
      setError(err.message || "No se pudo abrir el curso.");
    } finally {
      setCargandoDetalle(false);
    }
  };

  const inscribirse = async (id) => {
    try {
      setError(null);
      await inscribirseCurso(id);
      await Promise.all([cargar(), recargarDetalle(id)]);
      setMensaje("Inscripción confirmada. Ya puedes comenzar el curso.");
    } catch (err) {
      setError(err.message || "No se pudo inscribir en el curso.");
    }
  };

  const completar = async (leccionId) => {
    try {
      setError(null);
      await completarLeccion(leccionId);
      await Promise.all([cargar(), recargarDetalle(detalle.id)]);
      setMensaje("Lección completada.");
    } catch (err) {
      setError(err.message || "No se pudo completar la lección.");
    }
  };

  const evaluar = async () => {
    try {
      setError(null);
      const resultado = await evaluarCurso(detalle.id, respuestas);
      await Promise.all([cargar(), recargarDetalle(detalle.id)]);
      setMensaje(
        resultado.aprobado
          ? `Curso aprobado con ${resultado.nota}%. Se acreditaron +${detalle.recompensa_xp} XP y +${detalle.recompensa_pjg} PJG.`
          : `Obtuviste ${resultado.nota}%. Necesitas ${detalle.nota_minima}% para aprobar.`
      );
    } catch (err) {
      setError(err.message || "No se pudo evaluar el curso.");
    }
  };

  const guardarCurso = async (evento) => {
    evento.preventDefault();
    try {
      setError(null);
      await crearCurso({
        ...formCurso,
        nivel_requerido: formCurso.nivel_requerido === "" ? null : Number(formCurso.nivel_requerido),
        duracion_estimada: Number(formCurso.duracion_estimada) || 0,
        nota_minima: Number(formCurso.nota_minima),
        recompensa_xp: Number(formCurso.recompensa_xp),
        recompensa_pjg: Number(formCurso.recompensa_pjg),
      });
      setFormCurso(CURSO_VACIO);
      setMostrarCrear(false);
      await cargar();
      setMensaje("Curso creado correctamente.");
    } catch (err) {
      setError(err.message || "No se pudo crear el curso.");
    }
  };

  const guardarLeccion = async (evento) => {
    evento.preventDefault();
    try {
      setError(null);
      await crearLeccion({ ...formLeccion, curso: detalle.id, orden: Number(formLeccion.orden) || 0 });
      setFormLeccion(LECCION_VACIA);
      await Promise.all([cargar(), recargarDetalle(detalle.id)]);
      setMensaje("Lección agregada.");
    } catch (err) {
      setError(err.message || "No se pudo agregar la lección.");
    }
  };

  const guardarPregunta = async (evento) => {
    evento.preventDefault();
    try {
      setError(null);
      await crearPregunta({
        curso: detalle.id,
        enunciado: formPregunta.enunciado,
        opciones: formPregunta.opciones.split("\n").map((o) => o.trim()).filter(Boolean),
        respuesta_correcta: formPregunta.respuesta_correcta,
        orden: Number(formPregunta.orden) || 0,
      });
      setFormPregunta(PREGUNTA_VACIA);
      await recargarDetalle(detalle.id);
      setMensaje("Pregunta agregada.");
    } catch (err) {
      setError(err.message || "No se pudo agregar la pregunta.");
    }
  };

  const cursosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return cursos.filter((curso) => {
      if (filtroCategoria && curso.categoria !== filtroCategoria) return false;
      if (filtroEstado && estadoCurso(curso) !== filtroEstado) return false;
      if (texto) {
        const haystack = `${curso.titulo || ""} ${curso.descripcion || ""} ${curso.categoria_display || ""}`.toLowerCase();
        if (!haystack.includes(texto)) return false;
      }
      return true;
    });
  }, [cursos, busqueda, filtroCategoria, filtroEstado]);

  const detalleInscrito = Boolean(detalle?.inscrito);
  const detalleCompletado = Boolean(detalle?.completado);
  const leccionesCompletadas = detalle?.lecciones_completadas || [];
  const preguntas = detalle?.preguntas || [];
  const puedeEvaluar = detalleInscrito && !detalleCompletado && detalle?.progreso === 100 && preguntas.length > 0;

  return (
    <>
      <div className="jg-grid jg-grid--stats" style={{ marginBottom: 20 }}>
        <StatCard icono="libro" etiqueta="Cursos disponibles" valor={resumen?.cursos_disponibles ?? "—"} color="rgba(56,189,248,.2)" fondo="rgba(56,189,248,.12)" textoColor="#38BDF8" />
        <StatCard icono="reloj" etiqueta="En curso" valor={resumen?.en_curso ?? "—"} color="rgba(139,92,246,.25)" fondo="rgba(139,92,246,.14)" textoColor="#C4B5FD" />
        <StatCard icono="check" etiqueta="Completados" valor={resumen?.completados ?? "—"} color="rgba(34,197,94,.2)" fondo="rgba(34,197,94,.12)" textoColor="#22C55E" />
        <StatCard icono="medalla" etiqueta="Certificados" valor={resumen?.certificados ?? "—"} color="rgba(255,193,7,.2)" fondo="rgba(255,193,7,.12)" textoColor="#FFC107" />
      </div>

      {mensaje && <p className="jg-aviso" style={{ marginBottom: 20 }}>{mensaje}</p>}
      {error && <EmptyState icono="alerta" titulo="Ocurrió un problema" mensaje={error} />}

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Capacitaciones</h2>
            <span className="jg-panel__sub">Cursos, progreso, evaluaciones y certificados verificados por el sistema</span>
          </div>
          {admin && (
            <button type="button" className="jg-btn" onClick={() => setMostrarCrear((v) => !v)}>
              <Icon name={mostrarCrear ? "close" : "mas"} size={16} /> {mostrarCrear ? "Cerrar" : "Nuevo curso"}
            </button>
          )}
        </div>

        <div className="jg-cap-filtros">
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar curso..."
            aria-label="Buscar curso"
          />
          <select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} aria-label="Filtrar por categoría">
            <option value="">Todas las categorías</option>
            {CATEGORIAS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} aria-label="Filtrar por estado">
            <option value="">Todos los estados</option>
            <option value="disponible">Disponible</option>
            <option value="en_curso">En curso</option>
            <option value="completado">Completado</option>
          </select>
        </div>

        {admin && mostrarCrear && (
          <form className="jg-cap-admin-form" onSubmit={guardarCurso}>
            <h3 className="jg-section-title"><Icon name="libro" size={16} /> Crear curso</h3>
            <div className="jg-cap-form-grid">
              <label>Título<input value={formCurso.titulo} onChange={(e) => setFormCurso({ ...formCurso, titulo: e.target.value })} required /></label>
              <label>Categoría
                <select value={formCurso.categoria} onChange={(e) => setFormCurso({ ...formCurso, categoria: e.target.value })}>
                  {CATEGORIAS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <label>Nivel mínimo<input type="number" min="0" value={formCurso.nivel_requerido} onChange={(e) => setFormCurso({ ...formCurso, nivel_requerido: e.target.value })} placeholder="Opcional" /></label>
              <label>Duración (min)<input type="number" min="0" value={formCurso.duracion_estimada} onChange={(e) => setFormCurso({ ...formCurso, duracion_estimada: e.target.value })} /></label>
              <label>Nota mínima (%)<input type="number" min="0" max="100" value={formCurso.nota_minima} onChange={(e) => setFormCurso({ ...formCurso, nota_minima: e.target.value })} /></label>
              <label>Recompensa XP<input type="number" min="0" value={formCurso.recompensa_xp} onChange={(e) => setFormCurso({ ...formCurso, recompensa_xp: e.target.value })} /></label>
              <label>Recompensa PJG<input type="number" min="0" value={formCurso.recompensa_pjg} onChange={(e) => setFormCurso({ ...formCurso, recompensa_pjg: e.target.value })} /></label>
              <label className="jg-cap-form-grid__full">Descripción<textarea rows={3} value={formCurso.descripcion} onChange={(e) => setFormCurso({ ...formCurso, descripcion: e.target.value })} /></label>
            </div>
            <div className="jg-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="jg-btn jg-btn--ghost" onClick={() => setMostrarCrear(false)}>Cancelar</button>
              <button type="submit" className="jg-btn"><Icon name="check" size={16} /> Crear curso</button>
            </div>
          </form>
        )}

        {cargando ? (
          <LoadingSkeleton lineas={4} />
        ) : cursosFiltrados.length === 0 ? (
          <EmptyState
            icono="libro"
            titulo="No hay cursos para mostrar"
            mensaje={cursos.length ? "Prueba ajustando los filtros de búsqueda." : "Aún no hay cursos disponibles para tu perfil."}
          />
        ) : (
          <div className="jg-cap-grid">
            {cursosFiltrados.map((curso) => {
              const progreso = Number(curso.progreso || 0);
              return (
                <article key={curso.id} className={`jg-card jg-cap-card${curso.completado ? " is-completado" : ""}`}>
                  <div className="jg-cap-card__top">
                    <span className="jg-chip">{curso.categoria_display || curso.categoria}</span>
                    <span className={claseEstado(curso)}>{etiquetaEstado(curso)}</span>
                  </div>
                  <h3>{curso.titulo}</h3>
                  <p className="jg-muted jg-cap-card__desc">{curso.descripcion || "Sin descripción."}</p>
                  <div className="jg-cap-card__meta">
                    {curso.nivel_requerido ? <span className="jg-chip"><Icon name="estrella" size={12} /> Nivel {curso.nivel_requerido}</span> : null}
                    {curso.duracion_estimada ? <span className="jg-chip"><Icon name="reloj" size={12} /> {curso.duracion_estimada} min</span> : null}
                    <span className="jg-chip jg-chip--xp">+{curso.recompensa_xp} XP</span>
                    <span className="jg-chip jg-chip--oro">+{curso.recompensa_pjg} PJG</span>
                  </div>
                  <div className="jg-barra jg-barra--xp" role="progressbar" aria-valuenow={progreso} aria-valuemin="0" aria-valuemax="100">
                    <span style={{ width: `${progreso}%` }} />
                  </div>
                  <div className="jg-cap-card__footer">
                    <small className="jg-muted">{curso.completado ? "Curso completado" : curso.inscrito ? `Avance ${progreso}%` : "Sin iniciar"}</small>
                    <button type="button" className="jg-btn jg-btn--ghost" onClick={() => abrirCurso(curso.id)}>
                      {curso.inscrito ? "Continuar" : "Ver curso"} <Icon name="flecha" size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Mis certificados</h2>
            <span className="jg-panel__sub">Certificados emitidos por cursos completados</span>
          </div>
        </div>
        {certificados.length === 0 ? (
          <EmptyState icono="medalla" titulo="Aún no tienes certificados" mensaje="Completa un curso y aprueba su evaluación para obtener uno." />
        ) : (
          <div className="jg-grid" style={{ gap: 10 }}>
            {certificados.map((certificado) => (
              <article key={certificado.id} className="jg-cap-cert">
                <div>
                  <strong>{certificado.curso}</strong>
                  <p className="jg-muted" style={{ margin: "2px 0 0", fontSize: "0.78rem" }}>
                    {certificado.codigo} · {formatearFecha(certificado.fecha_emision)}
                    {certificado.nota != null ? ` · Nota ${certificado.nota}%` : ""}
                  </p>
                </div>
                <span className={`jg-chip ${certificado.anulado ? "jg-chip--peligro" : "jg-chip--exito"}`}>
                  {certificado.anulado ? "Anulado" : "Vigente"}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>

      {detalle && (
        <div className="modal-backdrop" onClick={() => setDetalle(null)} role="dialog" aria-modal="true">
          <div className="modal modal-ancho jg-cap-modal" onClick={(e) => e.stopPropagation()}>
            <div className="jg-cap-modal__head">
              <div>
                <div className="jg-row" style={{ marginBottom: 8 }}>
                  <span className="jg-chip">{detalle.categoria_display || detalle.categoria}</span>
                  <span className={claseEstado(detalle)}>{etiquetaEstado(detalle)}</span>
                </div>
                <h3 style={{ margin: 0 }}>{detalle.titulo}</h3>
                <p className="jg-muted" style={{ marginTop: 6 }}>{detalle.descripcion || "Sin descripción."}</p>
              </div>
              <button type="button" className="jg-btn jg-btn--ghost" onClick={() => setDetalle(null)} aria-label="Cerrar">
                <Icon name="close" size={16} />
              </button>
            </div>

            <div className="jg-cap-card__meta" style={{ marginBottom: 14 }}>
              <span className="jg-chip jg-chip--xp">+{detalle.recompensa_xp} XP</span>
              <span className="jg-chip jg-chip--oro">+{detalle.recompensa_pjg} PJG</span>
              <span className="jg-chip">Nota mínima {detalle.nota_minima}%</span>
              {detalle.duracion_estimada ? <span className="jg-chip"><Icon name="reloj" size={12} /> {detalle.duracion_estimada} min</span> : null}
            </div>

            <div className="jg-barra jg-barra--xp" role="progressbar" aria-valuenow={Number(detalle.progreso || 0)} aria-valuemin="0" aria-valuemax="100">
              <span style={{ width: `${Number(detalle.progreso || 0)}%` }} />
            </div>
            <p className="jg-muted" style={{ fontSize: "0.78rem", marginTop: 6 }}>{Number(detalle.progreso || 0)}% completado</p>

            {!detalleInscrito && !detalleCompletado && (
              <div style={{ margin: "16px 0" }}>
                <button type="button" className="jg-btn" onClick={() => inscribirse(detalle.id)}>
                  <Icon name="check" size={16} /> Inscribirme
                </button>
              </div>
            )}

            <h4 className="jg-section-title" style={{ marginTop: 20 }}><Icon name="libro" size={16} /> Lecciones</h4>
            {(detalle.lecciones || []).length === 0 ? (
              <p className="jg-muted">Este curso aún no tiene lecciones.</p>
            ) : (
              <div className="jg-grid" style={{ gap: 8 }}>
                {detalle.lecciones.map((leccion, idx) => {
                  const hecha = leccionesCompletadas.includes(leccion.id);
                  return (
                    <article key={leccion.id} className="jg-cap-leccion">
                      <div className="jg-cap-leccion__body">
                        <div className="jg-row" style={{ gap: 8, marginBottom: 4 }}>
                          <span className={`jg-chip ${hecha ? "jg-chip--exito" : ""}`}>{hecha ? "Completada" : `Lección ${idx + 1}`}</span>
                          <strong>{leccion.titulo}</strong>
                        </div>
                        {leccion.contenido && <p className="jg-muted" style={{ margin: 0, fontSize: "0.82rem" }}>{leccion.contenido}</p>}
                        {leccion.url && <a href={leccion.url} target="_blank" rel="noreferrer" className="jg-cap-link">Abrir recurso</a>}
                      </div>
                      {detalleInscrito && !detalleCompletado && !hecha && (
                        <button type="button" className="jg-btn jg-btn--ghost" onClick={() => completar(leccion.id)}>Completar</button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {admin && (
              <form className="jg-cap-admin-form" onSubmit={guardarLeccion} style={{ marginTop: 16 }}>
                <h5 className="jg-section-title"><Icon name="mas" size={15} /> Agregar lección</h5>
                <div className="jg-cap-form-grid">
                  <label>Título<input value={formLeccion.titulo} onChange={(e) => setFormLeccion({ ...formLeccion, titulo: e.target.value })} required /></label>
                  <label>Orden<input type="number" min="0" value={formLeccion.orden} onChange={(e) => setFormLeccion({ ...formLeccion, orden: e.target.value })} /></label>
                  <label className="jg-cap-form-grid__full">Contenido<textarea rows={2} value={formLeccion.contenido} onChange={(e) => setFormLeccion({ ...formLeccion, contenido: e.target.value })} /></label>
                  <label className="jg-cap-form-grid__full">URL (opcional)<input value={formLeccion.url} onChange={(e) => setFormLeccion({ ...formLeccion, url: e.target.value })} placeholder="https://..." /></label>
                </div>
                <div className="jg-row" style={{ justifyContent: "flex-end", marginTop: 10 }}>
                  <button type="submit" className="jg-btn jg-btn--ghost">Agregar lección</button>
                </div>
              </form>
            )}

            {puedeEvaluar && (
              <div className="jg-cap-admin-form" style={{ marginTop: 20 }}>
                <h4 className="jg-section-title"><Icon name="objetivo" size={16} /> Evaluación final</h4>
                <p className="jg-muted" style={{ fontSize: "0.82rem", marginBottom: 12 }}>Responde todas las preguntas. Necesitas {detalle.nota_minima}% para aprobar.</p>
                <div className="jg-grid" style={{ gap: 12 }}>
                  {preguntas.map((pregunta, idx) => (
                    <label key={pregunta.id} className="jg-cap-pregunta">
                      <span><strong>{idx + 1}.</strong> {pregunta.enunciado}</span>
                      <select
                        value={respuestas[pregunta.id] || ""}
                        onChange={(e) => setRespuestas({ ...respuestas, [pregunta.id]: e.target.value })}
                      >
                        <option value="">Selecciona una opción</option>
                        {(pregunta.opciones || []).map((opcion, i) => (
                          <option key={`${pregunta.id}-${i}`} value={String.fromCharCode(65 + i)}>{opcion}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="jg-row" style={{ justifyContent: "flex-end", marginTop: 14 }}>
                  <button type="button" className="jg-btn" onClick={evaluar}><Icon name="check" size={16} /> Enviar evaluación</button>
                </div>
              </div>
            )}

            {detalleInscrito && !detalleCompletado && detalle.progreso === 100 && preguntas.length === 0 && (
              <p className="jg-muted" style={{ marginTop: 16 }}>Completaste las lecciones. Este curso aún no tiene evaluación configurada.</p>
            )}

            {admin && (
              <form className="jg-cap-admin-form" onSubmit={guardarPregunta} style={{ marginTop: 16 }}>
                <h5 className="jg-section-title"><Icon name="mas" size={15} /> Agregar pregunta</h5>
                <div className="jg-cap-form-grid">
                  <label className="jg-cap-form-grid__full">Enunciado<input value={formPregunta.enunciado} onChange={(e) => setFormPregunta({ ...formPregunta, enunciado: e.target.value })} required /></label>
                  <label className="jg-cap-form-grid__full">Opciones (una por línea)<textarea rows={3} value={formPregunta.opciones} onChange={(e) => setFormPregunta({ ...formPregunta, opciones: e.target.value })} /></label>
                  <label>Respuesta correcta<input value={formPregunta.respuesta_correcta} onChange={(e) => setFormPregunta({ ...formPregunta, respuesta_correcta: e.target.value })} placeholder="A, B, C..." /></label>
                  <label>Orden<input type="number" min="0" value={formPregunta.orden} onChange={(e) => setFormPregunta({ ...formPregunta, orden: e.target.value })} /></label>
                </div>
                <div className="jg-row" style={{ justifyContent: "flex-end", marginTop: 10 }}>
                  <button type="submit" className="jg-btn jg-btn--ghost">Agregar pregunta</button>
                </div>
              </form>
            )}

            <div className="acciones" style={{ marginTop: 20 }}>
              <button type="button" className="jg-btn jg-btn--ghost" onClick={() => setDetalle(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {cargandoDetalle && !detalle && (
        <div className="modal-backdrop"><div className="modal"><LoadingSkeleton lineas={3} /></div></div>
      )}
    </>
  );
}
