import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { actualizarPedido, actualizarUbicacionCamion, listarCamiones, listarPedidos } from "../api";
import { EmptyState, StatCard } from "../components/game/Basicos";

const CENTRO_DEFECTO = [-33.4489, -70.6693]; // Santiago, Chile

function escaparHtml(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function coordValida(valor, min, max) {
  if (valor === null || valor === undefined || valor === "") return false;
  if (typeof valor === "string" && valor.trim() === "") return false;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= min && numero <= max;
}

function puntoValido(latitud, longitud) {
  return coordValida(latitud, -90, 90) && coordValida(longitud, -180, 180);
}

function pedidoUbicado(pedido) {
  return puntoValido(pedido?.latitud, pedido?.longitud);
}

function camionUbicado(camion) {
  return puntoValido(camion?.latitud, camion?.longitud);
}

function listaResultados(datos) {
  const lista = datos?.results ?? datos ?? [];
  return Array.isArray(lista) ? lista : [];
}

function mensajeError(error, alternativo) {
  return error?.message || alternativo;
}

function nombreCliente(pedido) {
  const nombreRegistrado = pedido?.cliente_nombre || pedido?.cliente?.nombre || pedido?.nombre;
  if (nombreRegistrado) return nombreRegistrado;
  if (typeof pedido?.cliente === "string") return pedido.cliente;
  return "";
}

function categoriaPedido(pedido) {
  const nombreRegistrado = pedido?.categoria?.nombre || pedido?.categoria_nombre || pedido?.categoria_slug;
  if (nombreRegistrado) return nombreRegistrado;
  if (typeof pedido?.categoria === "string") return pedido.categoria;
  return "";
}

function idPedido(pedido) {
  return pedido?.id ?? pedido?.pedido_id;
}

function idPedidoVisible(pedido) {
  if (pedido?.pedido_id) return String(pedido.pedido_id);
  return pedido?.id != null ? `#${pedido.id}` : "Pedido";
}

function normalizarTexto(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function pedidoCoincide(pedido, consulta) {
  if (!consulta) return true;
  const texto = normalizarTexto([
    idPedidoVisible(pedido),
    pedido?.id,
    nombreCliente(pedido),
    pedido?.direccion,
    pedido?.telefono,
    categoriaPedido(pedido),
    pedido?.observaciones,
    pedido?.fecha,
  ].join(" "));
  return texto.includes(consulta);
}

function camionCoincide(camion, consulta) {
  if (!consulta) return true;
  const texto = normalizarTexto([
    camion?.patente,
    camion?.id,
    camion?.estado,
    camion?.estado_display,
    camion?.motivo,
    camion?.observaciones,
  ].join(" "));
  return texto.includes(consulta);
}

function enlaceComoLlegar(latitud, longitud) {
  const destino = `${Number(latitud)},${Number(longitud)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}`;
}

function popupPedido(pedido) {
  const categoria = escaparHtml(categoriaPedido(pedido));
  const cantidad = pedido?.cantidad != null ? ` x ${escaparHtml(pedido.cantidad)}` : "";
  const latitud = Number(pedido.latitud);
  const longitud = Number(pedido.longitud);
  const enlace = escaparHtml(enlaceComoLlegar(latitud, longitud));
  const cliente = escaparHtml(nombreCliente(pedido));
  const observaciones = pedido?.observaciones
    ? `<br/><small>${escaparHtml(pedido.observaciones)}</small>`
    : "";

  return `<div style="min-width:210px;max-width:280px;line-height:1.45">
    <strong>Pedido ${escaparHtml(String(idPedidoVisible(pedido)))}</strong><br/>
    <span>${cliente}</span><br/>
    <small>${escaparHtml(pedido?.direccion || "")}</small><br/>
    <small>${categoria}${cantidad}</small><br/>
    <small>Fecha: ${escaparHtml(pedido?.fecha || "")}</small>
    ${pedido?.telefono ? `<br/><small>Tel: ${escaparHtml(pedido.telefono)}</small>` : ""}
    ${observaciones}
    <br/><a href="${enlace}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>
  </div>`;
}

function popupCamion(camion) {
  const latitud = Number(camion.latitud);
  const longitud = Number(camion.longitud);
  const enlace = escaparHtml(enlaceComoLlegar(latitud, longitud));
  const motivo = camion?.motivo ? `<br/><small>${escaparHtml(camion.motivo)}</small>` : "";
  const observaciones = camion?.observaciones
    ? `<br/><small>${escaparHtml(camion.observaciones)}</small>`
    : "";

  return `<div style="min-width:180px;max-width:280px;line-height:1.45">
    <strong>Camión ${escaparHtml(camion?.patente || `#${camion?.id}`)}</strong><br/>
    <small>${escaparHtml(camion?.estado_display || camion?.estado || "")}</small>
    ${motivo}
    ${observaciones}
    <br/><a href="${enlace}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>
  </div>`;
}

const ICONO_PEDIDO = L.divIcon({
  className: "jg-mapa-pedido",
  html: `<span style="
    display:flex;align-items:center;justify-content:center;
    width:34px;height:34px;border-radius:50%;
    background:#FF6B00;border:3px solid #fff;color:#fff;
    font-size:15px;font-weight:900;box-shadow:0 3px 12px rgba(0,0,0,.38);">P</span>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -18],
});

const ICONO_CAMION = L.divIcon({
  className: "jg-mapa-camion",
  html: `<span style="
    display:flex;align-items:center;justify-content:center;
    width:34px;height:34px;border-radius:50%;
    background:#1D4ED8;border:3px solid #fff;color:#fff;
    font-size:15px;font-weight:900;box-shadow:0 3px 12px rgba(0,0,0,.38);">C</span>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -18],
});

const ESTADO_PEDIDO = {
  RECIBIDO: "Recibido",
  PENDIENTE: "Pendiente",
  CONFIRMADO: "Confirmado",
  EN_REPARTO: "En reparto",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const ESTADOS_PEDIDO_PENDIENTE = ["RECIBIDO", "PENDIENTE", "CONFIRMADO", "EN_REPARTO"];

const FILTROS_UBICACION = [
  { valor: "todos", etiqueta: "Todos" },
  { valor: "ubicados", etiqueta: "Con ubicación" },
  { valor: "sin", etiqueta: "Sin ubicación" },
];

export default function PanelMapaPedidos() {
  const [pedidos, setPedidos] = useState([]);
  const [camiones, setCamiones] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [seleccionado, setSeleccionado] = useState(null); // {tipo:'pedido'|'camion', id}
  const [guardando, setGuardando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroUbicacion, setFiltroUbicacion] = useState("todos");
  const [actualizadoEn, setActualizadoEn] = useState(null);

  const contenedorRef = useRef(null);
  const mapaRef = useRef(null);
  const capaMarcadoresRef = useRef(null);
  const seleccionadoRef = useRef(null);
  const ubicarEnRef = useRef(null);
  const guardandoRef = useRef(false);
  const puntosRef = useRef([]);
  const cargaIdRef = useRef(0);

  useEffect(() => { seleccionadoRef.current = seleccionado; }, [seleccionado]);

  const cargar = useCallback(async () => {
    const cargaId = cargaIdRef.current + 1;
    cargaIdRef.current = cargaId;
    setCargando(true);
    setError(null);
    try {
      const [pedidosData, camionesData] = await Promise.all([listarPedidos(), listarCamiones()]);
      if (cargaIdRef.current !== cargaId) return;
      setPedidos(listaResultados(pedidosData));
      setCamiones(listaResultados(camionesData));
      setActualizadoEn(new Date());
    } catch (err) {
      if (cargaIdRef.current !== cargaId) return;
      setError(mensajeError(err, "No se pudieron cargar los datos del mapa."));
    } finally {
      if (cargaIdRef.current === cargaId) setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => () => { cargaIdRef.current += 1; }, []);

  useEffect(() => {
    if (!aviso) return undefined;
    const temporizador = setTimeout(() => setAviso(null), 4500);
    return () => clearTimeout(temporizador);
  }, [aviso]);

  const pedidosPendientes = useMemo(
    () => pedidos.filter((pedido) => ESTADOS_PEDIDO_PENDIENTE.includes(pedido.estado)),
    [pedidos]
  );
  const pedidosConUbicacion = useMemo(() => pedidosPendientes.filter(pedidoUbicado), [pedidosPendientes]);
  const pedidosSinUbicacion = useMemo(() => pedidosPendientes.filter((pedido) => !pedidoUbicado(pedido)), [pedidosPendientes]);
  const camionesActivos = useMemo(() => camiones.filter((camion) => camion.activo !== false), [camiones]);
  const camionesConUbicacion = useMemo(() => camionesActivos.filter(camionUbicado), [camionesActivos]);
  const camionesSinUbicacion = useMemo(() => camionesActivos.filter((camion) => !camionUbicado(camion)), [camionesActivos]);

  const consulta = normalizarTexto(busqueda);
  const pedidosVisibles = useMemo(() => pedidosPendientes.filter((pedido) => {
    if (!pedidoCoincide(pedido, consulta)) return false;
    if (filtroUbicacion === "ubicados") return pedidoUbicado(pedido);
    if (filtroUbicacion === "sin") return !pedidoUbicado(pedido);
    return true;
  }), [pedidosPendientes, consulta, filtroUbicacion]);
  const camionesVisibles = useMemo(() => camionesActivos.filter((camion) => {
    if (!camionCoincide(camion, consulta)) return false;
    if (filtroUbicacion === "ubicados") return camionUbicado(camion);
    if (filtroUbicacion === "sin") return !camionUbicado(camion);
    return true;
  }), [camionesActivos, consulta, filtroUbicacion]);

  const pedidosConUbicacionVisibles = useMemo(() => pedidosVisibles.filter(pedidoUbicado), [pedidosVisibles]);
  const camionesConUbicacionVisibles = useMemo(() => camionesVisibles.filter(camionUbicado), [camionesVisibles]);

  const ubicarEn = useCallback(async (seleccion, latitud, longitud) => {
    if (!seleccion || guardandoRef.current) return;

    if (!puntoValido(latitud, longitud)) {
      setError("La ubicación seleccionada no es válida.");
      return;
    }

    const payload = { latitud: Number(latitud), longitud: Number(longitud), ubicacion_confirmada: true };
    guardandoRef.current = true;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      if (seleccion.tipo === "pedido") await actualizarPedido(seleccion.id, payload);
      else await actualizarUbicacionCamion(seleccion.id, payload);
      setSeleccionado(null);
      await cargar();
      setAviso("Ubicación guardada correctamente.");
    } catch (err) {
      setError(mensajeError(err, "No se pudo guardar la ubicación."));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }, [cargar]);

  const quitarUbicacion = useCallback(async (tipo, id) => {
    if (guardandoRef.current) return;
    const payload = { latitud: null, longitud: null, ubicacion_confirmada: false };
    guardandoRef.current = true;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      if (tipo === "pedido") await actualizarPedido(id, payload);
      else await actualizarUbicacionCamion(id, payload);
      setSeleccionado(null);
      await cargar();
      setAviso("Ubicación eliminada.");
    } catch (err) {
      setError(mensajeError(err, "No se pudo quitar la ubicación."));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }, [cargar]);

  useEffect(() => { ubicarEnRef.current = ubicarEn; }, [ubicarEn]);

  const centrarMapa = useCallback(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    if (typeof mapa.invalidateSize === "function") mapa.invalidateSize();

    const puntos = puntosRef.current || [];
    if (puntos.length === 0) {
      mapa.setView(CENTRO_DEFECTO, 12);
      return;
    }

    try {
      mapa.fitBounds(puntos, { padding: [44, 44], maxZoom: 16 });
    } catch {
      mapa.setView(puntos[0], 13);
    }
  }, []);

  /* Inicializa el mapa una sola vez. */
  useEffect(() => {
    const contenedor = contenedorRef.current;
    if (!contenedor || mapaRef.current) return undefined;
    const mapa = L.map(contenedor).setView(CENTRO_DEFECTO, 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(mapa);
    capaMarcadoresRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    mapa.on("click", (e) => {
      const seleccion = seleccionadoRef.current;
      if (!seleccion || guardandoRef.current || !ubicarEnRef.current) return;
      void ubicarEnRef.current(seleccion, e.latlng.lat, e.latlng.lng);
    });

    if (typeof mapa.invalidateSize === "function") mapa.invalidateSize();
    let observador;
    if (typeof ResizeObserver !== "undefined") {
      observador = new ResizeObserver(() => {
        if (mapaRef.current === mapa) mapa.invalidateSize();
      });
      observador.observe(contenedor);
    }

    return () => {
      observador?.disconnect();
      mapa.remove();
      mapaRef.current = null;
      capaMarcadoresRef.current = null;
      puntosRef.current = [];
    };
  }, []);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa?.getContainer) return;
    mapa.getContainer().style.cursor = guardando ? "wait" : seleccionado ? "crosshair" : "";
  }, [guardando, seleccionado]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !guardandoRef.current) setSeleccionado(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /* Redibuja los marcadores cuando cambian los pedidos, camiones o filtros. */
  useEffect(() => {
    const mapa = mapaRef.current;
    const capa = capaMarcadoresRef.current;
    if (!mapa || !capa) return;
    capa.clearLayers();
    const puntos = [];

    pedidosConUbicacionVisibles.forEach((pedido) => {
      const punto = [Number(pedido.latitud), Number(pedido.longitud)];
      const marcador = L.marker(punto, {
        icon: ICONO_PEDIDO,
        title: `Pedido ${idPedidoVisible(pedido)} · ${nombreCliente(pedido)}`,
        alt: `Pedido ${idPedidoVisible(pedido)}`,
      });
      marcador.bindPopup(popupPedido(pedido));
      marcador.addTo(capa);
      puntos.push(punto);
    });

    camionesConUbicacionVisibles.forEach((camion) => {
      const punto = [Number(camion.latitud), Number(camion.longitud)];
      const marcador = L.marker(punto, {
        icon: ICONO_CAMION,
        title: `Camión ${camion.patente || `#${camion.id}`}`,
        alt: `Camión ${camion.patente || `#${camion.id}`}`,
      });
      marcador.bindPopup(popupCamion(camion));
      marcador.addTo(capa);
      puntos.push(punto);
    });

    puntosRef.current = puntos;
    if (puntos.length > 0) centrarMapa();
  }, [pedidosConUbicacionVisibles, camionesConUbicacionVisibles, centrarMapa]);

  const seleccionadoPedido = useMemo(
    () => (seleccionado?.tipo === "pedido"
      ? pedidos.find((pedido) => String(idPedido(pedido)) === String(seleccionado.id))
      : null),
    [pedidos, seleccionado]
  );
  const seleccionadoCamion = useMemo(
    () => (seleccionado?.tipo === "camion"
      ? camiones.find((camion) => String(camion.id) === String(seleccionado.id))
      : null),
    [camiones, seleccionado]
  );

  const seleccionadoNombre = seleccionadoPedido
    ? `Pedido ${String(idPedidoVisible(seleccionadoPedido))} · ${nombreCliente(seleccionadoPedido)}`
    : seleccionadoCamion
      ? `Camión ${seleccionadoCamion.patente || `#${seleccionadoCamion.id}`}`
      : "";

  const limpiarFiltros = () => {
    setBusqueda("");
    setFiltroUbicacion("todos");
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight">Mapa de pedidos y camiones</h2>
            <p className="text-[var(--texto-suave)] text-sm">
              Pedidos pendientes por entregar y ubicación de los camiones. Haz clic en un elemento
              de la lista y luego en el mapa para marcar o mover su ubicación.
            </p>
            {actualizadoEn && (
              <p className="mt-1 text-[11px] text-[var(--texto-suave)]">
                Última actualización: {actualizadoEn.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={centrarMapa}
              className="rounded-xl border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)]"
            >
              Centrar mapa
            </button>
            <button
              type="button"
              onClick={cargar}
              disabled={cargando || guardando}
              className="rounded-xl border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
            >
              {cargando ? "Actualizando..." : "Actualizar"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icono="tabla" etiqueta="Pedidos pendientes" valor={pedidosPendientes.length} />
          <StatCard icono="check" etiqueta="Con ubicación" valor={pedidosConUbicacion.length} />
          <StatCard icono="alerta" etiqueta="Sin ubicación" valor={pedidosSinUbicacion.length} />
          <StatCard icono="camion" etiqueta="Camiones localizados" valor={camionesConUbicacion.length} />
        </div>
      </div>

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm text-[var(--peligro)]" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Cerrar error" className="font-bold">×</button>
        </div>
      )}
      {aviso && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--exito)]/40 bg-[var(--exito)]/10 px-4 py-3 text-sm text-[var(--exito)]" role="status">
          <span>{aviso}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso" className="font-bold">×</button>
        </div>
      )}

      {seleccionado && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--naranja-brillo)]/50 bg-[var(--naranja-brillo)]/10 px-4 py-3 text-sm" aria-live="polite">
          <span>
            {guardando ? "Guardando ubicación..." : `Haz clic en el mapa para ubicar: ${seleccionadoNombre}. También puedes pulsar Escape para cancelar.`}
          </span>
          <button
            type="button"
            onClick={() => setSeleccionado(null)}
            disabled={guardando}
            className="rounded-lg border border-[var(--borde)] px-3 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
          >
            Cancelar
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-4">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px_auto] gap-3 md:items-end">
          <div>
            <label htmlFor="mapa-busqueda" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Buscar</label>
            <input
              id="mapa-busqueda"
              type="search"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Pedido, cliente, dirección, patente..."
              className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm focus:border-[var(--naranja-brillo)] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="mapa-filtro-ubicacion" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Ubicación</label>
            <select
              id="mapa-filtro-ubicacion"
              value={filtroUbicacion}
              onChange={(event) => setFiltroUbicacion(event.target.value)}
              className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm focus:border-[var(--naranja-brillo)] focus:outline-none"
            >
              {FILTROS_UBICACION.map((filtro) => (
                <option key={filtro.valor} value={filtro.valor}>{filtro.etiqueta}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={limpiarFiltros}
            disabled={!busqueda && filtroUbicacion === "todos"}
            className="rounded-xl border border-[var(--borde)] px-3 py-2 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
          >
            Limpiar
          </button>
        </div>
        <p className="mt-3 text-xs text-[var(--texto-suave)]">
          Mostrando {pedidosVisibles.length} pedido(s) y {camionesVisibles.length} camión(es).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <div
            ref={contenedorRef}
            className="h-[480px] w-full overflow-hidden rounded-2xl border border-[var(--borde)] bg-[var(--fondo-2)] md:h-[560px]"
            aria-label="Mapa de pedidos pendientes y camiones"
          />
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--borde)] bg-[var(--tarjeta)] px-3 py-2 text-xs text-[var(--texto-suave)]">
            <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#FF6B00]" /> Pedido</span>
            <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#1D4ED8]" /> Camión</span>
            <span>Haz clic en un punto para ver datos y ruta.</span>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="font-bold">Pedidos pendientes</h3>
              <span className="text-xs text-[var(--texto-suave)]">{pedidosConUbicacion.length} ubicados</span>
            </div>
            {cargando && pedidosPendientes.length === 0 && <p className="text-sm text-[var(--texto-suave)]">Cargando pedidos...</p>}
            {!cargando && pedidosPendientes.length === 0 && (
              <EmptyState icono="tabla" titulo="Sin pedidos pendientes" mensaje="No hay pedidos pendientes por entregar." />
            )}
            {!cargando && pedidosPendientes.length > 0 && pedidosVisibles.length === 0 && (
              <EmptyState icono="tabla" titulo="Sin coincidencias" mensaje="Cambia la búsqueda o el filtro de ubicación." />
            )}
            {pedidosVisibles.length > 0 && (
              <ul className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {pedidosVisibles.map((pedido) => {
                  const id = idPedido(pedido);
                  const ubicado = pedidoUbicado(pedido);
                  const activo = seleccionado?.tipo === "pedido" && String(seleccionado.id) === String(id);
                  const key = pedido.id ?? pedido.pedido_id ?? pedido.direccion;
                  return (
                    <li key={key} className={`rounded-xl border p-3 ${activo ? "border-[var(--naranja-brillo)] bg-[var(--fondo-2)]" : "border-[var(--borde)]"}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold">{idPedidoVisible(pedido)}</p>
                          <p className="text-sm font-semibold truncate">{nombreCliente(pedido) || "Cliente sin nombre"}</p>
                          <p className="text-xs text-[var(--texto-suave)] truncate">{pedido.direccion}</p>
                          <p className="text-xs text-[var(--texto-suave)]">
                            {(categoriaPedido(pedido) || "Categoría")} x {pedido.cantidad ?? "—"}
                            {pedido.fecha ? ` · ${pedido.fecha}` : ""}
                          </p>
                          {pedido.telefono && <p className="text-xs text-[var(--texto-suave)] truncate">Tel: {pedido.telefono}</p>}
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                            ubicado
                              ? "border-[var(--exito)]/50 bg-[var(--exito)]/10 text-[var(--exito)]"
                              : "border-[var(--alerta)]/50 bg-[var(--alerta)]/10 text-[var(--alerta)]"
                          }`}
                        >
                          {ubicado ? "Ubicado" : "Sin ubicación"}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-[var(--texto-suave)] uppercase tracking-wider">{ESTADO_PEDIDO[pedido.estado] || pedido.estado}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={guardando || id == null}
                          onClick={() => setSeleccionado(activo ? null : { tipo: "pedido", id })}
                          aria-pressed={activo}
                          className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
                        >
                          {activo ? "Seleccionado" : ubicado ? "Mover ubicación" : "Marcar ubicación"}
                        </button>
                        {ubicado && (
                          <button
                            type="button"
                            disabled={guardando}
                            onClick={() => quitarUbicacion("pedido", id)}
                            className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold text-[var(--peligro)] hover:border-[var(--peligro)] disabled:opacity-60"
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="font-bold">Camiones</h3>
              <span className="text-xs text-[var(--texto-suave)]">{camionesConUbicacion.length} localizados</span>
            </div>
            {!cargando && camionesActivos.length === 0 && (
              <EmptyState icono="camion" titulo="Sin camiones" mensaje="No hay camiones activos registrados." />
            )}
            {!cargando && camionesActivos.length > 0 && camionesVisibles.length === 0 && (
              <EmptyState icono="camion" titulo="Sin coincidencias" mensaje="Cambia la búsqueda o el filtro de ubicación." />
            )}
            {camionesVisibles.length > 0 && (
              <ul className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {camionesVisibles.map((camion) => {
                  const ubicado = camionUbicado(camion);
                  const activo = seleccionado?.tipo === "camion" && String(seleccionado.id) === String(camion.id);
                  return (
                    <li key={camion.id ?? camion.patente} className={`rounded-xl border p-3 ${activo ? "border-[var(--naranja-brillo)] bg-[var(--fondo-2)]" : "border-[var(--borde)]"}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold">{camion.patente || `#${camion.id}`}</p>
                          <p className="text-xs text-[var(--texto-suave)]">{camion.estado_display || camion.estado || ""}</p>
                          {camion.motivo && <p className="text-xs text-[var(--texto-suave)] truncate">{camion.motivo}</p>}
                          {camion.observaciones && <p className="text-xs text-[var(--texto-suave)] truncate">{camion.observaciones}</p>}
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                            ubicado
                              ? "border-[var(--exito)]/50 bg-[var(--exito)]/10 text-[var(--exito)]"
                              : "border-[var(--alerta)]/50 bg-[var(--alerta)]/10 text-[var(--alerta)]"
                          }`}
                        >
                          {ubicado ? "Localizado" : "Sin ubicación"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={guardando || camion.id == null}
                          onClick={() => setSeleccionado(activo ? null : { tipo: "camion", id: camion.id })}
                          aria-pressed={activo}
                          className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
                        >
                          {activo ? "Seleccionado" : ubicado ? "Mover" : "Ubicar"}
                        </button>
                        {ubicado && (
                          <button
                            type="button"
                            disabled={guardando}
                            onClick={() => quitarUbicacion("camion", camion.id)}
                            className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold text-[var(--peligro)] hover:border-[var(--peligro)] disabled:opacity-60"
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {camionesSinUbicacion.length > 0 && (
              <p className="mt-3 text-xs text-[var(--texto-suave)]">
                {camionesSinUbicacion.length} camión(es) sin ubicación. Selecciona uno y haz clic en el mapa.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
