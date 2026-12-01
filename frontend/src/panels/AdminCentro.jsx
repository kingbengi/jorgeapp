import { useEffect, useState } from "react";
import {
  actualizarBodega,
  actualizarUsuario,
  crearBodega,
  crearCamion,
  crearUsuario,
  eliminarUsuario,
  listarAuditoria,
  listarBodegas,
  listarCamiones,
  listarPerfiles,
  listarUsuarios,
  obtenerResumenEstadistico,
} from "../api";
import Icon from "../components/game/Icon";
import { EmptyState, LoadingSkeleton, StatCard } from "../components/game/Basicos";
import { formatearFechaHora } from "../game/config";

function valorSeguro(resultado, fallback = []) {
  if (!resultado || resultado.status !== "fulfilled") return fallback;
  return resultado.value?.results ?? resultado.value ?? fallback;
}

export default function AdminCentro({ datos }) {
  const [estado, setEstado] = useState({ cargando: true, error: null });
  const [info, setInfo] = useState({ usuarios: [], perfiles: [], auditoria: [], resumen: null });
  const [bodegas, setBodegas] = useState([]);
  const [formBodega, setFormBodega] = useState({ nombre: "", codigo: "", direccion: "", descripcion: "" });
  const [guardandoBodega, setGuardandoBodega] = useState(false);
  const [mensajeBodega, setMensajeBodega] = useState(null);
  const [errorBodega, setErrorBodega] = useState(null);
  const [camiones, setCamiones] = useState([]);
  const [formCamion, setFormCamion] = useState({ patente: "", observaciones: "" });
  const [guardandoCamion, setGuardandoCamion] = useState(false);
  const [mensajeCamion, setMensajeCamion] = useState(null);
  const [errorCamion, setErrorCamion] = useState(null);
  const [formUsuario, setFormUsuario] = useState({ email: "", nombre: "", password: "", rol: "BODEGUERO" });
  const [guardandoUsuario, setGuardandoUsuario] = useState(false);
  const [mensajeUsuario, setMensajeUsuario] = useState(null);
  const [errorUsuario, setErrorUsuario] = useState(null);
  const [editandoUsuarioId, setEditandoUsuarioId] = useState(null);
  const [formEditUsuario, setFormEditUsuario] = useState({ nombre: "", telefono: "", rol: "BODEGUERO", is_active: true, password: "" });
  const [guardandoEditUsuario, setGuardandoEditUsuario] = useState(false);

  useEffect(() => {
    let activo = true;
    Promise.allSettled([
      listarUsuarios(),
      listarPerfiles(),
      listarAuditoria(),
      obtenerResumenEstadistico(),
      listarBodegas(),
      listarCamiones(),
    ]).then(([usuarios, perfiles, auditoria, resumen, bodegasRes, camionesRes]) => {
      if (!activo) return;
      setInfo({
        usuarios: valorSeguro(usuarios),
        perfiles: valorSeguro(perfiles),
        auditoria: valorSeguro(auditoria),
        resumen: resumen.status === "fulfilled" ? resumen.value : null,
      });
      setBodegas(valorSeguro(bodegasRes));
      setCamiones(valorSeguro(camionesRes));
      // Un fallo aislado del resumen no debe ocultar todo el centro de control.
      setEstado({ cargando: false, error: null });
    });
    return () => { activo = false; };
  }, []);

  const guardarBodega = async (evento) => {
    evento.preventDefault();
    setGuardandoBodega(true);
    setErrorBodega(null);
    setMensajeBodega(null);
    try {
      const creada = await crearBodega(formBodega);
      setBodegas((actual) => [...actual, creada]);
      setFormBodega({ nombre: "", codigo: "", direccion: "", descripcion: "" });
      setMensajeBodega(`Bodega “${creada.nombre}” creada correctamente.`);
    } catch (err) {
      setErrorBodega(err.message || "No se pudo crear la bodega.");
    } finally {
      setGuardandoBodega(false);
    }
  };

  const guardarCamion = async (evento) => {
    evento.preventDefault();
    setGuardandoCamion(true);
    setErrorCamion(null);
    setMensajeCamion(null);
    try {
      const creado = await crearCamion(formCamion);
      setCamiones((actual) => [...actual, creado]);
      setFormCamion({ patente: "", observaciones: "" });
      setMensajeCamion(`Camión ${creado.patente} creado correctamente.`);
    } catch (err) {
      setErrorCamion(err.message || "No se pudo crear el camión.");
    } finally {
      setGuardandoCamion(false);
    }
  };

  const guardarUsuario = async (evento) => {
    evento.preventDefault();
    setGuardandoUsuario(true);
    setErrorUsuario(null);
    setMensajeUsuario(null);
    try {
      const creado = await crearUsuario(formUsuario);
      setInfo((actual) => ({ ...actual, usuarios: [...actual.usuarios, creado] }));
      setFormUsuario({ email: "", nombre: "", password: "", rol: "BODEGUERO" });
      setMensajeUsuario(`Cuenta “${creado.email}” creada. Ya puede iniciar sesión.`);
    } catch (err) {
      setErrorUsuario(err.message || "No se pudo crear la cuenta.");
    } finally {
      setGuardandoUsuario(false);
    }
  };

  const iniciarEdicionUsuario = (u) => {
    setEditandoUsuarioId(u.id);
    setFormEditUsuario({
      nombre: u.nombre || "",
      telefono: u.telefono || "",
      rol: (u.roles?.[0] || "BODEGUERO").toUpperCase(),
      is_active: u.is_active !== false,
      password: "",
    });
    setErrorUsuario(null);
    setMensajeUsuario(null);
  };

  const guardarEdicionUsuario = async (evento) => {
    evento.preventDefault();
    if (!editandoUsuarioId) return;
    setGuardandoEditUsuario(true);
    setErrorUsuario(null);
    setMensajeUsuario(null);
    try {
      const payload = {
        nombre: formEditUsuario.nombre,
        telefono: formEditUsuario.telefono,
        rol: formEditUsuario.rol,
        is_active: formEditUsuario.is_active,
      };
      if (formEditUsuario.password.trim()) payload.password = formEditUsuario.password;
      const actualizado = await actualizarUsuario(editandoUsuarioId, payload);
      setInfo((actual) => ({
        ...actual,
        usuarios: actual.usuarios.map((u) => (u.id === editandoUsuarioId ? actualizado : u)),
      }));
      setEditandoUsuarioId(null);
      setMensajeUsuario(`Usuario “${actualizado.email}” actualizado.`);
    } catch (err) {
      setErrorUsuario(err.message || "No se pudo actualizar el usuario.");
    } finally {
      setGuardandoEditUsuario(false);
    }
  };

  const borrarUsuario = async (u) => {
    if (!window.confirm(`¿Eliminar la cuenta ${u.email}? Esta acción no se puede deshacer.`)) return;
    setErrorUsuario(null);
    setMensajeUsuario(null);
    try {
      await eliminarUsuario(u.id);
      setInfo((actual) => ({ ...actual, usuarios: actual.usuarios.filter((x) => x.id !== u.id) }));
      if (editandoUsuarioId === u.id) setEditandoUsuarioId(null);
      setMensajeUsuario(`Usuario “${u.email}” eliminado.`);
    } catch (err) {
      setErrorUsuario(err.message || "No se pudo eliminar el usuario.");
    }
  };

  const cambiarEstadoBodega = async (bodega) => {
    setErrorBodega(null);
    try {
      const actualizada = await actualizarBodega(bodega.id, { activa: !bodega.activa });
      setBodegas((actual) => actual.map((b) => (b.id === bodega.id ? actualizada : b)));
    } catch (err) {
      setErrorBodega(err.message || "No se pudo actualizar la bodega.");
    }
  };

  if (estado.cargando) return <LoadingSkeleton lineas={5} />;
  if (estado.error) return <EmptyState icono="alerta" titulo="Centro de control parcial" mensaje={estado.error} />;

  const pjgTotal = info.perfiles.reduce((sum, p) => sum + Number(p.monedas_gas_coin || 0), 0);
  const xpTotal = info.perfiles.reduce((sum, p) => sum + Number(p.xp || 0), 0);
  const saldos = info.resumen?.saldos || {};
  const totalCilindros = Object.values(saldos).reduce(
    (sum, saldo) => sum + Number(saldo?.LLENO || 0) + Number(saldo?.VACIO || 0),
    0
  );
  const alertas = Object.entries(saldos).filter(([, saldo]) => Number(saldo?.LLENO || 0) < 0 || Number(saldo?.VACIO || 0) < 0);

  const tarjetas = [
    { icono: "usuarios", etiqueta: "Trabajadores", valor: info.usuarios.length, nota: "Cuentas registradas" },
    { icono: "caja", etiqueta: "Cilindros en bodega", valor: totalCilindros, nota: `Saldos al ${info.resumen?.fecha || "—"}` },
    { icono: "check", etiqueta: "Movimientos del día", valor: info.resumen?.total_movimientos || 0, nota: "Operaciones registradas" },
    { icono: "xp", etiqueta: "XP total", valor: xpTotal, nota: "Experiencia acumulada", color: "rgba(139,92,246,.2)", fondo: "rgba(139,92,246,.12)", textoColor: "#C4B5FD" },
    { icono: "moneda", etiqueta: "PJG en circulación", valor: pjgTotal, nota: "Saldo agregado real", color: "rgba(255,193,7,.2)", fondo: "rgba(255,193,7,.12)", textoColor: "#FFC107" },
    { icono: "libro", etiqueta: "Misiones activas", valor: (datos.misiones || []).filter((m) => m.activa).length, nota: "Configuradas en el sistema" },
  ];

  return (
    <>
      <div className="jg-grid jg-grid--stats">
        {tarjetas.map((t) => <StatCard key={t.etiqueta} {...t} />)}
      </div>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Reportes de operación</h2><span className="jg-panel__sub">Datos reales de inventario</span></div>
          {Object.keys(saldos).length ? (
            <ul className="jg-lista">
              {Object.entries(saldos).map(([categoria, saldo]) => (
                <li key={categoria}>
                  <span>{categoria}</span>
                  <span className="jg-num">L {saldo.LLENO || 0} · V {saldo.VACIO || 0}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="caja" titulo="Sin saldos disponibles" mensaje="Aún no hay movimientos que generen saldos de bodega." />
          )}
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Alertas críticas</h2></div>
          {alertas.length ? (
            alertas.map(([categoria, saldo]) => (
              <div key={categoria} className="jg-alerta" style={{ marginBottom: 8 }}>
                <Icon name="alerta" size={18} />
                <span><strong>{categoria}</strong> con saldo negativo (L {saldo.LLENO}, V {saldo.VACIO})</span>
              </div>
            ))
          ) : (
            <EmptyState icono="escudo" titulo="Sin alertas de stock" mensaje="Los saldos calculados no presentan valores negativos." />
          )}
        </section>
      </div>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Usuarios y roles</h2><span className="jg-panel__sub">CRUD de cuentas y roles técnicos</span></div>
          <div className="tabla-scroll">
            <table className="tabla">
              <thead><tr><th>Usuario</th><th>Roles</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {info.usuarios.map((u) => (
                  <tr key={u.id}>
                    <td>{u.nombre || u.email}<small className="jg-muted" style={{ display: "block" }}>{u.email}</small></td>
                    <td>{u.roles?.join(", ") || "—"}</td>
                    <td>{u.is_active ? "Activo" : "Inactivo"}</td>
                    <td>
                      <div className="jg-row" style={{ gap: 6, flexWrap: "wrap" }}>
                        <button type="button" className="jg-btn jg-btn--ghost" onClick={() => iniciarEdicionUsuario(u)}>Editar</button>
                        <button type="button" className="jg-btn jg-btn--ghost" onClick={() => borrarUsuario(u)}>Eliminar</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editandoUsuarioId && (
            <form className="cap-form" onSubmit={guardarEdicionUsuario} style={{ marginTop: 14 }}>
              <strong style={{ gridColumn: "1 / -1" }}>Editar usuario #{editandoUsuarioId}</strong>
              <input placeholder="Nombre" value={formEditUsuario.nombre} onChange={(e) => setFormEditUsuario({ ...formEditUsuario, nombre: e.target.value })} />
              <input placeholder="Teléfono" value={formEditUsuario.telefono} onChange={(e) => setFormEditUsuario({ ...formEditUsuario, telefono: e.target.value })} />
              <select value={formEditUsuario.rol} onChange={(e) => setFormEditUsuario({ ...formEditUsuario, rol: e.target.value })}>
                <option value="BODEGUERO">Bodeguero</option>
                <option value="ADMINISTRADOR">Administrador</option>
              </select>
              <select value={formEditUsuario.is_active ? "1" : "0"} onChange={(e) => setFormEditUsuario({ ...formEditUsuario, is_active: e.target.value === "1" })}>
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
              <input placeholder="Nueva contraseña (opcional)" type="password" value={formEditUsuario.password} onChange={(e) => setFormEditUsuario({ ...formEditUsuario, password: e.target.value })} minLength={8} />
              <div className="jg-row" style={{ gap: 8 }}>
                <button type="submit" className="jg-btn" disabled={guardandoEditUsuario}>{guardandoEditUsuario ? "Guardando..." : "Guardar cambios"}</button>
                <button type="button" className="jg-btn jg-btn--ghost" onClick={() => setEditandoUsuarioId(null)}>Cancelar</button>
              </div>
            </form>
          )}

          <form className="cap-form" onSubmit={guardarUsuario} style={{ marginTop: 14 }}>
            <strong style={{ gridColumn: "1 / -1" }}>Crear cuenta</strong>
            <input placeholder="Correo electrónico *" type="email" value={formUsuario.email} onChange={(e) => setFormUsuario({ ...formUsuario, email: e.target.value })} required />
            <input placeholder="Nombre" value={formUsuario.nombre} onChange={(e) => setFormUsuario({ ...formUsuario, nombre: e.target.value })} />
            <input placeholder="Contraseña *" type="password" value={formUsuario.password} onChange={(e) => setFormUsuario({ ...formUsuario, password: e.target.value })} required minLength={8} />
            <select value={formUsuario.rol} onChange={(e) => setFormUsuario({ ...formUsuario, rol: e.target.value })}>
              <option value="BODEGUERO">Bodeguero</option>
              <option value="ADMINISTRADOR">Administrador</option>
            </select>
            <button type="submit" className="jg-btn" disabled={guardandoUsuario}>
              {guardandoUsuario ? "Creando..." : "Crear cuenta"}
            </button>
          </form>
          {mensajeUsuario && <p className="cap-logro">{mensajeUsuario}</p>}
          {errorUsuario && <p className="jg-error">{errorUsuario}</p>}
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head"><h2>Auditoría</h2><span className="jg-panel__sub">Acciones críticas registradas</span></div>
          {info.auditoria.length ? (
            <ul className="jg-lista">
              {info.auditoria.slice(0, 8).map((log) => (
                <li key={log.id}>
                  <span><strong>{log.accion || log.entidad}</strong><small style={{ display: "block" }}>{log.usuario_email || "Sistema"} · {formatearFechaHora(log.fecha)}</small></span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="escudo" titulo="Sin registros de auditoría" mensaje="No hay acciones críticas registradas." />
          )}
        </section>
      </div>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <h2>Bodegas registradas</h2>
          <span className="jg-panel__sub">Alta y activación de almacenes (solo administradores)</span>
        </div>

        <form className="cap-form" onSubmit={guardarBodega} style={{ marginBottom: 16 }}>
          <input placeholder="Nombre de la bodega *" value={formBodega.nombre} onChange={(e) => setFormBodega({ ...formBodega, nombre: e.target.value })} required />
          <input placeholder="Código (opcional)" value={formBodega.codigo} onChange={(e) => setFormBodega({ ...formBodega, codigo: e.target.value })} />
          <input placeholder="Dirección" value={formBodega.direccion} onChange={(e) => setFormBodega({ ...formBodega, direccion: e.target.value })} />
          <input placeholder="Descripción" value={formBodega.descripcion} onChange={(e) => setFormBodega({ ...formBodega, descripcion: e.target.value })} />
          <button type="submit" className="jg-btn" disabled={guardandoBodega}>
            {guardandoBodega ? "Creando..." : "Crear bodega"}
          </button>
        </form>

        {mensajeBodega && <p className="cap-logro">{mensajeBodega}</p>}
        {errorBodega && <p className="jg-error">{errorBodega}</p>}

        {bodegas.length ? (
          <div className="tabla-scroll">
            <table className="tabla">
              <thead>
                <tr><th>Bodega</th><th>Código</th><th>Dirección</th><th>Estado</th><th>Acción</th></tr>
              </thead>
              <tbody>
                {bodegas.map((b) => (
                  <tr key={b.id}>
                    <td>{b.nombre}</td>
                    <td>{b.codigo || "—"}</td>
                    <td>{b.direccion || "—"}</td>
                    <td>{b.activa ? "Activa" : "Inactiva"}</td>
                    <td>
                      <button type="button" className="jg-btn jg-btn--ghost" onClick={() => cambiarEstadoBodega(b)}>
                        {b.activa ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icono="caja" titulo="Sin bodegas registradas" mensaje="Crea la primera bodega para organizar los movimientos por almacén." />
        )}
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <h2>Camiones registrados</h2>
          <span className="jg-panel__sub">Lista disponible para salidas de bodega (solo administradores)</span>
        </div>

        <form className="cap-form" onSubmit={guardarCamion} style={{ marginBottom: 16 }}>
          <input placeholder="Patente *" value={formCamion.patente} onChange={(e) => setFormCamion({ ...formCamion, patente: e.target.value })} required />
          <input placeholder="Observaciones" value={formCamion.observaciones} onChange={(e) => setFormCamion({ ...formCamion, observaciones: e.target.value })} />
          <button type="submit" className="jg-btn" disabled={guardandoCamion}>
            {guardandoCamion ? "Creando..." : "Crear camión"}
          </button>
        </form>

        {mensajeCamion && <p className="cap-logro">{mensajeCamion}</p>}
        {errorCamion && <p className="jg-error">{errorCamion}</p>}

        {camiones.length ? (
          <div className="tabla-scroll">
            <table className="tabla">
              <thead><tr><th>Patente</th><th>Estado</th><th>Activo</th></tr></thead>
              <tbody>
                {camiones.map((c) => (
                  <tr key={c.id}>
                    <td>{c.patente}</td>
                    <td>{c.estado_display || c.estado}</td>
                    <td>{c.activo ? "Sí" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icono="camion" titulo="Sin camiones registrados" mensaje="Crea camiones para poder agregar salidas en el conteo de bodega." />
        )}
      </section>

      <section className="jg-card jg-panel">
        <p className="jg-section-title">Módulos sin datos en el sistema</p>
        <p className="jg-muted" style={{ fontSize: "0.82rem" }}>
          Taller mecánico, seguridad, clientes con deuda, proveedores y reportes avanzados
          no exponen información real en el backend actual. Se muestran como pendientes para evitar
          indicadores inventados en decisiones empresariales.
        </p>
      </section>
    </>
  );
}
