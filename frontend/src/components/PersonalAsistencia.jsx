import { useCallback, useEffect, useState } from "react";
import {
  agregarPersonalAsistencia,
  historialAsistenciaPersonal,
  listarUsuariosAsistencia,
  obtenerAsistenciaPersonalDia,
  quitarPersonalAsistencia,
  registrarAsistenciaPersonal,
} from "../api";
import { EmptyState, LoadingSkeleton } from "./game/Basicos";
import Icon from "./game/Icon";
import { fechaLocalISO, formatearFecha } from "../game/config";

const ESTADOS = [
  { valor: "", etiqueta: "Sin registrar" },
  { valor: "PRESENTE", etiqueta: "Presente" },
  { valor: "AUSENTE", etiqueta: "Ausente" },
  { valor: "TARDANZA", etiqueta: "Tardanza" },
  { valor: "LICENCIA", etiqueta: "Licencia" },
  { valor: "JUSTIFICADO", etiqueta: "Justificado (legado)", legado: true },
];

const ETIQUETA_ESTADO = Object.fromEntries(ESTADOS.map((e) => [e.valor, e.etiqueta]));
const lista = (respuesta) =>
  Array.isArray(respuesta) ? respuesta : (respuesta?.results ?? []);

function Aviso({ mensaje }) {
  if (!mensaje) return null;
  return (
    <p
      className="jg-aviso"
      style={{
        marginBottom: 16,
        borderColor: mensaje.error ? "rgba(239,68,68,.35)" : "rgba(34,197,94,.35)",
      }}
    >
      {mensaje.error ? mensaje.texto : mensaje.texto || mensaje}
    </p>
  );
}

export default function PersonalAsistencia() {
  const [fecha, setFecha] = useState(fechaLocalISO);
  const [candidatos, setCandidatos] = useState([]);
  const [dia, setDia] = useState({ fecha: "", personal: [], resumen: {} });
  const [historial, setHistorial] = useState([]);
  const [observaciones, setObservaciones] = useState({});
  const [estados, setEstados] = useState({});
  const [seleccionado, setSeleccionado] = useState("");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [guardandoId, setGuardandoId] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [usuarios, diaData, historialData] = await Promise.all([
        listarUsuariosAsistencia(),
        obtenerAsistenciaPersonalDia(fecha),
        historialAsistenciaPersonal({ desde: fecha, hasta: fecha }),
      ]);
      const elementos = diaData?.personal ?? [];
      setCandidatos(lista(usuarios));
      setDia(diaData ?? { fecha, personal: [], resumen: {} });
      setHistorial(lista(historialData));
      const borradores = {};
      const estadosIniciales = {};
      elementos.forEach((item) => {
        borradores[item.usuario.id] = item.asistencia?.observaciones || "";
        estadosIniciales[item.usuario.id] = item.asistencia?.estado || "";
      });
      setObservaciones(borradores);
      setEstados(estadosIniciales);
    } catch (err) {
      setError(err?.message || "No se pudo cargar el personal y su asistencia.");
    } finally {
      setCargando(false);
    }
  }, [fecha]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const personal = dia.personal || [];
  const idsEnPersonal = new Set(personal.map((item) => item.usuario.id));
  const disponibles = candidatos.filter((usuario) => !idsEnPersonal.has(usuario.id));
  const resumen = dia.resumen || {};

  const agregar = async (evento) => {
    evento?.preventDefault();
    if (!seleccionado) return;
    setProcesando(true);
    setMensaje(null);
    try {
      await agregarPersonalAsistencia(Number(seleccionado));
      setSeleccionado("");
      setMensaje({ texto: "Trabajador agregado al personal." });
      await cargar();
    } catch (err) {
      setMensaje({ error: true, texto: err?.message || "No se pudo agregar al trabajador." });
    } finally {
      setProcesando(false);
    }
  };

  const quitar = async (item) => {
    setProcesando(true);
    setMensaje(null);
    try {
      await quitarPersonalAsistencia(item.id);
      setMensaje({ texto: `${item.usuario.nombre} ya no está en el personal.` });
      await cargar();
    } catch (err) {
      setMensaje({ error: true, texto: err?.message || "No se pudo quitar al trabajador." });
    } finally {
      setProcesando(false);
    }
  };

  const guardar = async (item, estado) => {
    setGuardandoId(item.usuario.id);
    setMensaje(null);
    try {
      await registrarAsistenciaPersonal({
        usuario: item.usuario.id,
        fecha,
        estado,
        observaciones: observaciones[item.usuario.id] || "",
      });
      setMensaje({ texto: `Asistencia de ${item.usuario.nombre} guardada.` });
      await cargar();
    } catch (err) {
      setMensaje({ error: true, texto: err?.message || "No se pudo guardar la asistencia." });
    } finally {
      setGuardandoId(null);
    }
  };

  return (
    <section className="jg-card jg-panel">
      <div className="jg-panel__head">
        <div>
          <h2>Personal y asistencia</h2>
          <span className="jg-panel__sub">
            Elige trabajadores existentes y toma la asistencia de cada día.
          </span>
        </div>
        <span className="jg-chip jg-chip--exito">
          <Icon name="usuarios" size={14} /> {personal.length} en el personal
        </span>
      </div>

      <Aviso mensaje={mensaje} />

      <div className="jg-field" style={{ marginBottom: 16 }}>
        <span>Fecha de la jornada</span>
        <input
          className="jg-input"
          type="date"
          aria-label="Fecha de asistencia"
          value={fecha}
          max={fechaLocalISO()}
          onChange={(evento) => {
            setFecha(evento.target.value || fechaLocalISO());
            setMensaje(null);
          }}
        />
      </div>

      {cargando ? (
        <LoadingSkeleton lineas={4} />
      ) : error ? (
        <EmptyState icono="alerta" titulo="No se pudo cargar la asistencia" mensaje={error} />
      ) : (
        <>
          <div className="jg-grid jg-grid--stats" style={{ marginBottom: 20 }}>
            {ESTADOS.filter((estado) => estado.valor && !estado.legado).map((estado) => (
              <div key={estado.valor} className="jg-chip jg-chip--oro">
                {estado.etiqueta}: {resumen[estado.valor] || 0}
              </div>
            ))}
            {Boolean(resumen.JUSTIFICADO) && (
              <div className="jg-chip">Justificado (legado): {resumen.JUSTIFICADO}</div>
            )}
            <div className="jg-chip">Sin registrar: {resumen.SIN_REGISTRO || 0}</div>
          </div>

          <form onSubmit={agregar} className="jg-asistencia-alta">
            <label className="jg-field">
              <span>Agregar trabajador</span>
              <select
                className="jg-input"
                aria-label="Agregar trabajador al personal"
                value={seleccionado}
                onChange={(evento) => setSeleccionado(evento.target.value)}
              >
                <option value="">Selecciona un usuario existente</option>
                {disponibles.map((usuario) => (
                  <option key={usuario.id} value={usuario.id}>
                    {usuario.nombre || usuario.email} · {usuario.email}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="jg-btn" disabled={!seleccionado || procesando}>
              <Icon name="usuario" size={15} />
              {procesando ? "Procesando..." : "Agregar al personal"}
            </button>
          </form>

          {personal.length ? (
            <ul className="jg-lista" style={{ margin: "16px 0 20px" }}>
              {personal.map((item) => (
                <li key={item.id}>
                  <span className="jg-row" style={{ gap: 10 }}>
                    <span className="jg-personaje-actividad__icono">
                      <Icon name="usuario" size={15} />
                    </span>
                    <span>
                      <strong style={{ display: "block" }}>
                        {item.usuario.nombre || item.usuario.email}
                      </strong>
                      <small>{item.usuario.cargo_nombre} · {item.usuario.email}</small>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="jg-btn jg-btn--ghost"
                    aria-label={`Quitar a ${item.usuario.nombre || item.usuario.email} del personal`}
                    disabled={procesando}
                    onClick={() => quitar(item)}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icono="usuarios"
              titulo="Aún no hay personal registrado"
              mensaje="Selecciona un usuario existente para empezar a tomar la asistencia."
            />
          )}

          {personal.length > 0 && (
            <div className="tabla-scroll">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Trabajador</th>
                    <th>Estado</th>
                    <th>Observaciones</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {personal.map((item) => {
                    const nombre = item.usuario.nombre || item.usuario.email;
                    const estadoActual = estados[item.usuario.id] ?? "";
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{nombre}</strong>
                          <small className="jg-muted" style={{ display: "block" }}>
                            {item.usuario.cargo_nombre}
                          </small>
                        </td>
                        <td>
                          <select
                            className="jg-input"
                            aria-label={`Estado de ${nombre}`}
                            value={estadoActual}
                            onChange={(evento) =>
                              setEstados((actual) => ({
                                ...actual,
                                [item.usuario.id]: evento.target.value,
                              }))
                            }
                          >
                            {ESTADOS.map((estado) => (
                              <option key={estado.valor || "sin"} value={estado.valor}>
                                {estado.etiqueta}
                              </option>
                            ))}
                          </select>
                          <div className="jg-row" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                            {ESTADOS.filter((estado) => estado.valor && !estado.legado).map((estado) => (
                              <button
                                key={estado.valor}
                                type="button"
                                className={`jg-chip${estadoActual === estado.valor ? " jg-chip--oro" : ""}`}
                                style={{ cursor: "pointer" }}
                                aria-label={`Marcar ${estado.etiqueta.toLowerCase()} a ${nombre}`}
                                title={estado.etiqueta}
                                disabled={guardandoId === item.usuario.id}
                                onClick={() => {
                                  setEstados((actual) => ({
                                    ...actual,
                                    [item.usuario.id]: estado.valor,
                                  }));
                                  guardar(item, estado.valor);
                                }}
                              >
                                {estado.etiqueta.slice(0, 1)}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td>
                          <input
                            className="jg-input"
                            aria-label={`Observaciones de ${nombre}`}
                            value={observaciones[item.usuario.id] || ""}
                            placeholder="Opcional"
                            onChange={(evento) =>
                              setObservaciones((actual) => ({
                                ...actual,
                                [item.usuario.id]: evento.target.value,
                              }))
                            }
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="jg-btn jg-btn--ghost"
                            aria-label={`Guardar asistencia de ${nombre}`}
                            disabled={!estadoActual || guardandoId === item.usuario.id}
                            onClick={() => guardar(item, estadoActual)}
                          >
                            {guardandoId === item.usuario.id ? "Guardando..." : "Guardar"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="jg-panel__head" style={{ marginTop: 24, marginBottom: 8 }}>
            <h2>Historial del día</h2>
            <span className="jg-panel__sub">{formatearFecha(`${fecha}T00:00:00`)}</span>
          </div>
          {historial.length ? (
            <ul className="jg-lista">
              {historial.map((registro) => (
                <li key={registro.id}>
                  <span className="jg-row" style={{ gap: 10 }}>
                    <Icon name="reloj" size={15} />
                    <span>
                      <strong style={{ display: "block" }}>
                        {registro.usuario?.nombre || registro.usuario?.email}
                      </strong>
                      <small>
                        {registro.estado_display || ETIQUETA_ESTADO[registro.estado]}
                        {registro.registrado_por_nombre
                          ? ` · marcado por ${registro.registrado_por_nombre}`
                          : " · reportado por el trabajador"}
                      </small>
                    </span>
                  </span>
                  {registro.observaciones && <small>{registro.observaciones}</small>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icono="historial"
              titulo="Sin registros para esta fecha"
              mensaje="Cuando guardes la asistencia aparecerá aquí."
            />
          )}
        </>
      )}
    </section>
  );
}
