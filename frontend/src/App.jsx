import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTH_CHANGED_EVENT,
  getToken,
  getUser,
  listarAjustes,
  listarMovimientos,
  login,
  logout,
  registrarError,
  obtenerCategorias,
  obtenerEventos,
  obtenerInsignias,
  obtenerInsigniasConseguidas,
  obtenerInventarioDelDia,
  obtenerMisiones,
  obtenerPerfil,
  obtenerUsuarioActual,
  resumenCapacitaciones,
  validarMovimiento,
} from "./api";
import Login from "./components/Login";
import AppShell from "./components/AppShell";
import MovimientoModal from "./components/MovimientoModal";
import CerrarJornadaModal from "./components/CerrarJornadaModal";
import CapacitacionesPanel from "./components/CapacitacionesPanel";
import CambiarPasswordModal from "./components/CambiarPasswordModal";
import SolicitarAjusteModal from "./components/SolicitarAjusteModal";
import RewardToast from "./components/RewardToast";
import { esGustavo, esLoreto, fechaLocalISO } from "./game/config";

import PanelDashboard from "./panels/Dashboard";
import PanelInicioSimple from "./panels/InicioSimple";
import PanelBodega from "./panels/Bodega";
import PanelConteoBodega from "./panels/ConteoBodega";
import PanelMovimientos from "./panels/Movimientos";
import PanelFlota from "./panels/Flota";
import PanelMisiones from "./panels/Misiones";
import PanelPerfil from "./panels/Perfil";
import PanelLogros from "./panels/Logros";
import PanelPJG from "./panels/PJG";
import PanelClasificacion from "./panels/Clasificacion";
import PanelNotificaciones from "./panels/Notificaciones";
import PanelAdmin from "./panels/AdminCentro";
import PanelPedidos from "./components/PanelPedidos";
import PanelMapaPedidos from "./components/PanelMapaPedidos";
import PanelIntegraciones from "./components/PanelIntegraciones";

const OPERACIONES = [
  { valor: "COMPRA", etiqueta: "Compra" },
  { valor: "ENTRADA", etiqueta: "Descarga de camión" },
  { valor: "VENTA", etiqueta: "Venta" },
  { valor: "MERMA", etiqueta: "Merma" },
  { valor: "DEVOLUCION", etiqueta: "Devolución" },
  { valor: "INTERCAMBIO", etiqueta: "Intercambio" },
  { valor: "CANJE", etiqueta: "Canje proveedor" },
];

export default function App() {
  const [autenticado, setAutenticado] = useState(() => Boolean(getToken()));
  const [usuario, setUsuario] = useState(() => getUser());
  const [pestana, setPestana] = useState("dashboard");
  const [fecha, setFecha] = useState(() => fechaLocalISO());
  const [detalle, setDetalle] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [movimientosPendientes, setMovimientosPendientes] = useState([]);
  const [ajustes, setAjustes] = useState([]);
  const [filtroTipo, setFiltroTipo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [errorGamificacion, setErrorGamificacion] = useState(null);
  const [modal, setModal] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [insignias, setInsignias] = useState([]);
  const [catalogoInsignias, setCatalogoInsignias] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [misiones, setMisiones] = useState([]);
  const [resumenCap, setResumenCap] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [mensajeLogin, setMensajeLogin] = useState(null);
  const [solicitudMovimiento, setSolicitudMovimiento] = useState(null);
  const [reward, setReward] = useState(null);
  const prevStats = useRef(null);
  // Guard por usuario: evita repetir las peticiones cuando el token ya venía
  // en localStorage y el efecto corre antes y después del login.
  const gamificacionCargadaPara = useRef(null);
  const notificacionesCargadasPara = useRef(null);

  useEffect(() => {
    const sincronizar = () => {
      setAutenticado(Boolean(getToken()));
      setUsuario(getUser());
    };
    window.addEventListener(AUTH_CHANGED_EVENT, sincronizar);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, sincronizar);
  }, []);

  useEffect(() => {
    if (!aviso) return undefined;
    const temporizador = setTimeout(() => setAviso(null), 4500);
    return () => clearTimeout(temporizador);
  }, [aviso]);

  const refrescarGamificacion = useCallback(async () => {
    setErrorGamificacion(null);
    try {
      const [perfilData, insigData, catalogoData, eventosData, misionesData, resumen] = await Promise.all([
        obtenerPerfil().catch((err) => { registrarError("No se pudo cargar el perfil", err); return null; }),
        obtenerInsigniasConseguidas().catch((err) => { registrarError("No se pudieron cargar las insignias", err); return { results: [] }; }),
        obtenerInsignias().catch(() => ({ results: [] })),
        obtenerEventos().catch(() => ({ results: [] })),
        obtenerMisiones().catch((err) => { registrarError("No se pudieron cargar las misiones", err); return { results: [] }; }),
        resumenCapacitaciones().catch((err) => { registrarError("No se pudo cargar el resumen de capacitaciones", err); return null; }),
      ]);
      const nuevasInsignias = insigData?.results ?? insigData ?? [];
      const prev = prevStats.current;
      if (perfilData && prev) {
        const dxp = (perfilData.xp ?? 0) - (prev.xp ?? 0);
        const dpjg = (perfilData.monedas_gas_coin ?? 0) - (prev.pjg ?? 0);
        const dnivel = (perfilData.nivel ?? 1) - (prev.nivel ?? 1);
        const dinsig = nuevasInsignias.length - (prev.insignias ?? 0);
        if (dnivel > 0) {
          setReward({ icono: "trofeo", etiqueta: "Nivel alcanzado", titulo: "¡Nivel arriba!", detalle: `Has alcanzado el nivel ${perfilData.nivel}.` });
        } else if (dinsig > 0) {
          setReward({ icono: "medalla", etiqueta: "Logro desbloqueado", titulo: "Nueva insignia", detalle: "Tu actividad verificada ha sido reconocida." });
        } else if (dxp > 0 || dpjg > 0) {
          setReward({ icono: "chispa", etiqueta: "Recompensa recibida", titulo: "Buen trabajo", detalle: "Actividad verificada por el sistema." });
        }
      }
      if (perfilData) {
        prevStats.current = {
          xp: perfilData.xp ?? 0,
          pjg: perfilData.monedas_gas_coin ?? 0,
          nivel: perfilData.nivel ?? 1,
          insignias: nuevasInsignias.length,
        };
      }
      setPerfil(perfilData);
      setInsignias(nuevasInsignias);
      setCatalogoInsignias(catalogoData?.results ?? catalogoData ?? []);
      setEventos(eventosData?.results ?? eventosData ?? []);
      setMisiones(misionesData?.results ?? misionesData ?? []);
      setResumenCap(resumen);
    } catch (err) {
      // La gamificación no debe bloquear la operación principal, pero el
      // fallo queda registrado para poder diagnosticarlo.
      registrarError("No se pudo refrescar la gamificación", err);
      setErrorGamificacion(
        err?.message || "No pudimos cargar tu progreso. Inténtalo de nuevo."
      );
    }
  }, []);

  useEffect(() => {
    if (!autenticado || usuario?.debe_cambiar_password) return;
    // StrictMode ejecuta el efecto dos veces en desarrollo y el evento de
    // autenticación crea un objeto `usuario` nuevo; sin este guard se duplican
    // todas las peticiones (y se puede competir por el refresh de JWT).
    if (gamificacionCargadaPara.current === usuario?.id) return;
    gamificacionCargadaPara.current = usuario?.id;
    refrescarGamificacion();
  }, [autenticado, usuario?.id, usuario?.debe_cambiar_password, refrescarGamificacion]);

  const cargarDatos = useCallback(async () => {
    if (!autenticado || pestanaEfectiva !== "inventario" || usuario?.debe_cambiar_password) return;
    setCargando(true);
    setError(null);
    try {
      const [detalleData, movs, cats, ajustesData] = await Promise.all([
        obtenerInventarioDelDia(fecha),
        listarMovimientos({ fecha, tipo: filtroTipo }),
        obtenerCategorias(),
        listarAjustes().catch(() => ({ results: [] })),
      ]);
      setDetalle(detalleData);
      setMovimientos(movs?.results ?? movs ?? []);
      setCategorias(cats?.results ?? cats ?? []);
      setAjustes(ajustesData?.results ?? ajustesData ?? []);
    } catch (err) {
      setError(err.message || "No se pudo cargar el inventario.");
    } finally {
      setCargando(false);
    }
  }, [autenticado, pestana, fecha, filtroTipo, usuario?.debe_cambiar_password]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const recargarNotificaciones = useCallback(async () => {
    if (!autenticado || usuario?.debe_cambiar_password) return;
    try {
      const datos = await listarMovimientos({ validado: "false" });
      setMovimientosPendientes(
        (datos?.results ?? datos ?? []).filter((m) => !m.validado).slice(0, 20)
      );
    } catch (err) {
      registrarError("No se pudieron cargar las notificaciones", err);
    }
  }, [autenticado, usuario?.debe_cambiar_password]);

  useEffect(() => {
    if (!autenticado || usuario?.debe_cambiar_password) return;
    if (notificacionesCargadasPara.current === usuario?.id) return;
    notificacionesCargadasPara.current = usuario?.id;
    recargarNotificaciones();
  }, [autenticado, usuario?.id, usuario?.debe_cambiar_password, recargarNotificaciones]);

  // Recarga movimientos y ajustes aunque estemos en otra pestaña: las acciones
  // de validación y solicitudes de ajuste deben reflejarse de inmediato.
  const recargarMovimientos = useCallback(async () => {
    if (!autenticado || usuario?.debe_cambiar_password) return;
    try {
      const [movs, ajustesData] = await Promise.all([
        listarMovimientos({ fecha, tipo: filtroTipo }),
        listarAjustes().catch((err) => {
          registrarError("No se pudieron cargar los ajustes", err);
          return { results: [] };
        }),
      ]);
      setMovimientos(movs?.results ?? movs ?? []);
      setAjustes(ajustesData?.results ?? ajustesData ?? []);
    } catch (err) {
      registrarError("No se pudieron recargar los movimientos", err);
    }
  }, [autenticado, usuario?.debe_cambiar_password, fecha, filtroTipo]);

  const handleLogin = async (email, password) => {
    await login(email, password);
    setUsuario(getUser());
    setAutenticado(true);
    setPestana(esLoreto(usuario) ? "pedidos" : "dashboard");
    setMensajeLogin(null);
    setAviso(null);
    prevStats.current = null;
    // No se resetea el guard aquí: con un token previo en localStorage el
    // efecto ya cargó para este usuario y repetirlo duplicaría las peticiones.
  };

  const handleCambioPassword = () => {
    setAutenticado(false);
    setUsuario(null);
    setPerfil(null);
    setInsignias([]);
    prevStats.current = null;
    gamificacionCargadaPara.current = null;
    notificacionesCargadasPara.current = null;
    setMensajeLogin("Contraseña actualizada. Inicia sesión con la nueva contraseña.");
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // La sesión local se cierra de todas formas.
    }
    setAutenticado(false);
    setUsuario(null);
    setPerfil(null);
    setInsignias([]);
    setCatalogoInsignias([]);
    setMovimientos([]);
    setMovimientosPendientes([]);
    setAjustes([]);
    setEventos([]);
    setMisiones([]);
    setResumenCap(null);
    setDetalle(null);
    setModal(null);
    setAviso(null);
    setSolicitudMovimiento(null);
    prevStats.current = null;
    gamificacionCargadaPara.current = null;
    notificacionesCargadasPara.current = null;
  };

  const handleValidar = async (movimientoId) => {
    try {
      await validarMovimiento(movimientoId);
      await Promise.all([
        cargarDatos(),
        recargarMovimientos(),
        recargarNotificaciones(),
        refrescarGamificacion(),
      ]);
      setAviso("Movimiento validado. Recompensa acreditada por el sistema.");
    } catch (err) {
      setError(err.message || "No se pudo validar el movimiento.");
    }
  };

  const handleMovimientoRegistrado = async () => {
    setAviso("Movimiento registrado correctamente.");
    await Promise.all([
      cargarDatos(),
      recargarMovimientos(),
      recargarNotificaciones(),
      refrescarGamificacion(),
    ]);
  };

  const handleJornadaCerrada = async () => {
    setAviso("Jornada cerrada y conteo físico registrado.");
    await Promise.all([cargarDatos(), refrescarGamificacion()]);
  };

  const handleSolicitudAjuste = async () => {
    setAviso("Solicitud de ajuste enviada. Un administrador deberá revisarla.");
    await recargarMovimientos();
  };

  if (!autenticado) {
    return <Login onLogin={handleLogin} mensaje={mensajeLogin} />;
  }

  const datos = {
    perfil,
    insignias: catalogoInsignias,
    insigniasConseguidas: insignias,
    eventos,
    misiones,
    resumenCap,
    detalle,
  };

  const notificaciones = movimientosPendientes
    .filter((m) => !m.validado)
    .slice(0, 4)
    .map((m) => ({
      icon: "caja",
      title: `Movimiento pendiente #${m.id}`,
      message: `${m.tipo} · ${m.categoria_nombre || m.categoria_slug || ""} · ${m.cantidad} u.`,
    }));

  // Si falló la carga, dejar de mostrar skeleton y exhibir el error con botón
  // de reintento en cada panel.
  const cargandoGamificacion = !perfil && !errorGamificacion;

  const esLoretoUser = esLoreto(usuario);
  const pestanasLoreto = ["pedidos", "mapa", "integraciones"];
  const pestanaEfectiva = esLoretoUser
    ? (pestanasLoreto.includes(pestana) ? pestana : "pedidos")
    : pestana;

  return (
    <>
      <AppShell
        usuario={usuario}
        perfil={perfil}
        pestana={pestanaEfectiva}
        onNavegar={setPestana}
        onLogout={handleLogout}
        notificaciones={notificaciones}
      >
        {aviso && <p className="jg-aviso" style={{ marginBottom: 20 }}>{aviso}</p>}

        {pestanaEfectiva === "dashboard" &&
          (esGustavo(usuario) ? (
            <PanelInicioSimple usuario={usuario} onNavegar={setPestana} />
          ) : (
            <PanelDashboard
              datos={datos}
              usuario={usuario}
              cargando={cargandoGamificacion}
              error={errorGamificacion}
              onNavegar={setPestana}
            />
          ))}

        {pestanaEfectiva === "inventario" && (
          <PanelBodega
            fecha={fecha}
            onFecha={setFecha}
            detalle={detalle}
            filtroTipo={filtroTipo}
            onFiltroTipo={setFiltroTipo}
            movimientos={movimientos}
            categorias={categorias}
            ajustes={ajustes}
            operaciones={OPERACIONES}
            cargando={cargando}
            error={error}
            usuario={usuario}
            onModal={setModal}
            onValidar={handleValidar}
            onSolicitarAjuste={setSolicitudMovimiento}
            onVerMovimientos={() => setPestana("movimientos")}
            onActualizado={async () => {
              setAviso("Inventario de la jornada registrado correctamente.");
              await Promise.all([cargarDatos(), refrescarGamificacion()]);
            }}
          />
        )}

        {pestanaEfectiva === "conteo" && (
          <PanelConteoBodega
            onAviso={setAviso}
            onActualizado={refrescarGamificacion}
          />
        )}

        {pestanaEfectiva === "movimientos" && (
          <PanelMovimientos
            usuario={usuario}
            onValidar={handleValidar}
            onSolicitarAjuste={setSolicitudMovimiento}
            onIrBodega={() => setPestana("inventario")}
            onNotificar={setAviso}
            onActualizado={async () => {
              await refrescarGamificacion();
            }}
          />
        )}

        {pestanaEfectiva === "flota" && <PanelFlota usuario={usuario} onGuardado={refrescarGamificacion} />}

        {pestanaEfectiva === "misiones" && (
          <PanelMisiones
            datos={datos}
            usuario={usuario}
            cargando={cargandoGamificacion}
            error={errorGamificacion}
            onRecargar={refrescarGamificacion}
          />
        )}
        {pestanaEfectiva === "perfil" && (
          <PanelPerfil
            datos={datos}
            usuario={usuario}
            cargando={cargandoGamificacion}
            error={errorGamificacion}
            onRecargar={async () => {
              const [u] = await Promise.all([
                obtenerUsuarioActual().catch(() => null),
                refrescarGamificacion(),
              ]);
              if (u) setUsuario(u);
            }}
          />
        )}
        {pestanaEfectiva === "logros" && <PanelLogros datos={datos} cargando={cargandoGamificacion} error={errorGamificacion} />}
        {pestanaEfectiva === "pjg" && <PanelPJG datos={datos} cargando={cargandoGamificacion} error={errorGamificacion} />}
        {pestanaEfectiva === "clasificacion" && <PanelClasificacion usuario={usuario} datos={datos} />}
        {pestanaEfectiva === "notificaciones" && <PanelNotificaciones datos={datos} />}
        {pestanaEfectiva === "admin" && <PanelAdmin datos={datos} />}
        {pestanaEfectiva === "capacitaciones" && <CapacitacionesPanel usuario={usuario} />}
        {pestanaEfectiva === "pedidos" && <PanelPedidos />}
        {pestanaEfectiva === "mapa" && <PanelMapaPedidos />}
        {pestanaEfectiva === "integraciones" && <PanelIntegraciones />}
      </AppShell>

      {OPERACIONES.some((op) => op.valor === modal) && (
        <MovimientoModal
          tipo={modal}
          fecha={fecha}
          detalle={detalle}
          onClose={() => setModal(null)}
          onMovimientoRegistrado={handleMovimientoRegistrado}
        />
      )}
      {modal === "cerrar" && (
        <CerrarJornadaModal
          fecha={fecha}
          detalle={detalle}
          onClose={() => setModal(null)}
          onCerrada={handleJornadaCerrada}
        />
      )}
      {solicitudMovimiento && (
        <SolicitarAjusteModal
          movimiento={solicitudMovimiento}
          onClose={() => setSolicitudMovimiento(null)}
          onSolicitado={handleSolicitudAjuste}
        />
      )}
      {usuario?.debe_cambiar_password && <CambiarPasswordModal onCambio={handleCambioPassword} />}
      <RewardToast reward={reward} onClose={() => setReward(null)} />
    </>
  );
}
