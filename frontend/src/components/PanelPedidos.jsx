import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  actualizarPedido,
  crearPedido,
  listarPedidos,
  obtenerCategorias,
} from "../api";
import { EmptyState, StatCard } from "../components/game/Basicos";
import { fechaLocalISO, formatearFecha } from "../game/config";

const ESTADO_ETIQUETA = {
  RECIBIDO: "Recibido",
  PENDIENTE: "Pendiente",
  CONFIRMADO: "Confirmado",
  EN_REPARTO: "En reparto",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const ESTADO_CLASE = {
  RECIBIDO: "border-[var(--alerta)]/50 bg-[var(--alerta)]/10 text-[var(--alerta)]",
  PENDIENTE: "border-[var(--alerta)]/50 bg-[var(--alerta)]/10 text-[var(--alerta)]",
  CONFIRMADO: "border-[var(--exito)]/50 bg-[var(--exito)]/10 text-[var(--exito)]",
  EN_REPARTO: "border-[var(--info, var(--naranja-brillo))]/50 bg-[var(--naranja-brillo)]/10 text-[var(--naranja-brillo)]",
  ENTREGADO: "border-[var(--exito)]/50 bg-[var(--exito)]/10 text-[var(--exito)]",
  CANCELADO: "border-[var(--peligro)]/50 bg-[var(--peligro)]/10 text-[var(--peligro)]",
};

const ESTADOS_FILTRO = [
  "RECIBIDO",
  "PENDIENTE",
  "CONFIRMADO",
  "EN_REPARTO",
  "ENTREGADO",
  "CANCELADO",
];

const PENDIENTES = new Set(["RECIBIDO", "PENDIENTE"]);
const VENTAS_CONFIRMADAS = new Set(["CONFIRMADO", "EN_REPARTO", "ENTREGADO"]);

function dinero(valor) {
  const numero = Number(valor) || 0;
  try {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: "CLP",
      maximumFractionDigits: 0,
    }).format(numero);
  } catch {
    return `$${numero.toLocaleString("es-CL")}`;
  }
}

function hoyISO() {
  return fechaLocalISO();
}

function fechaRecepcion(pedido) {
  if (pedido.creado_en) {
    const fecha = new Date(pedido.creado_en);
    if (!Number.isNaN(fecha.getTime())) return fechaLocalISO(fecha);
  }
  return pedido.fecha || "";
}

function horaRecepcion(pedido) {
  if (!pedido.creado_en) return "—";
  const fecha = new Date(pedido.creado_en);
  if (Number.isNaN(fecha.getTime())) return "—";
  return fecha.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
}

function formatosDe(pedido) {
  if (Array.isArray(pedido.formatos) && pedido.formatos.length) {
    return pedido.formatos
      .map((f) => {
        const formato = f.formato_kg ? `${f.formato_kg} KG` : f.formato || "Formato";
        return `${formato} x${f.cantidad}`;
      })
      .join(", ");
  }
  if (pedido.producto) return pedido.producto;
  if (pedido.categoria?.nombre) return pedido.categoria.nombre;
  return "—";
}

function telefonoWhatsApp(telefono) {
  let digitos = String(telefono || "").replace(/\D/g, "");
  if (!digitos) return null;
  if (digitos.startsWith("56")) return `https://wa.me/${digitos}`;
  if (digitos.startsWith("9") && digitos.length === 9) return `https://wa.me/56${digitos}`;
  if (digitos.length === 8) return `https://wa.me/56${digitos}`;
  return `https://wa.me/${digitos}`;
}

function reproducirSonido(audioCtxRef) {
  try {
    const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!Ctx) return;
    if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
    const ctx = audioCtxRef.current;
    Promise.resolve(ctx.resume()).catch(() => {});
    const oscilador = ctx.createOscillator();
    const ganancia = ctx.createGain();
    oscilador.type = "sine";
    oscilador.frequency.value = 880;
    ganancia.gain.value = 0.08;
    oscilador.connect(ganancia);
    ganancia.connect(ctx.destination);
    oscilador.start();
    oscilador.stop(ctx.currentTime + 0.18);
  } catch {
    /* El navegador puede bloquear audio sin interacción del usuario. */
  }
}

function notificacionVisual(pedido) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Pedido nuevo en JorgeGas", {
        body: `${pedido.nombre || pedido.telefono || "Cliente"} · ${formatosDe(pedido)}`,
        tag: `pedido-${pedido.id}`,
      });
    }
  } catch {
    /* Sin soporte de notificaciones. */
  }
}

const FORM_VACIO = {
  nombre: "",
  telefono: "",
  direccion: "",
  correo: "",
  comuna: "",
  medio_pago: "",
  producto: "",
  cantidad: 1,
  fecha: "",
  observaciones: "",
  total: "",
  repartidor: "",
  categoria_id: "",
};

export default function PanelPedidos() {
  const [pedidos, setPedidos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [nuevos, setNuevos] = useState(() => new Set());
  const [detalle, setDetalle] = useState(null);
  const [edicion, setEdicion] = useState(null);
  const [avisosActivados, setAvisosActivados] = useState(false);

  const [filtroFecha, setFiltroFecha] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [filtroComuna, setFiltroComuna] = useState("");
  const [filtroRepartidor, setFiltroRepartidor] = useState("");
  const [filtroMedioPago, setFiltroMedioPago] = useState("");
  const [filtroFormato, setFiltroFormato] = useState("");
  const [buscar, setBuscar] = useState("");

  const [formulario, setFormulario] = useState(FORM_VACIO);

  const idsConocidosRef = useRef(null);
  const audioCtxRef = useRef(null);

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true);
    if (!silencioso) setError(null);
    try {
      const data = await listarPedidos();
      const lista = data?.results ?? data ?? [];
      setPedidos(lista);

      const idsActuales = new Set(lista.map((p) => p.id));
      if (idsConocidosRef.current === null) {
        idsConocidosRef.current = idsActuales; // primera carga: no marcar historial
      } else {
        const known = idsConocidosRef.current;
        const recienLlegados = lista.filter((p) => !known.has(p.id));
        if (recienLlegados.length > 0) {
          setNuevos((prev) => {
            const siguiente = new Set(prev);
            recienLlegados.forEach((p) => siguiente.add(p.id));
            return siguiente;
          });
          setAviso(
            `${recienLlegados.length} pedido${recienLlegados.length !== 1 ? "s" : ""} nuevo${recienLlegados.length !== 1 ? "s" : ""} recibido${recienLlegados.length !== 1 ? "s" : ""}.`
          );
          reproducirSonido(audioCtxRef);
          recienLlegados.forEach((p) => notificacionVisual(p));
        }
        idsConocidosRef.current = idsActuales;
      }
    } catch (err) {
      if (!silencioso) setError(err.message || "No se pudieron cargar los pedidos.");
    } finally {
      if (!silencioso) setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    obtenerCategorias()
      .then((cats) => setCategorias(cats?.results ?? cats ?? []))
      .catch(() => setCategorias([]));
  }, []);

  /* Tiempo real: consulta periódica ligera; estable y compatible con Render. */
  useEffect(() => {
    const intervalo = setInterval(() => { cargar(true); }, 15000);
    return () => clearInterval(intervalo);
  }, [cargar]);

  const activarAvisos = useCallback(async () => {
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "default") {
        await Notification.requestPermission();
      }
      reproducirSonido(audioCtxRef); // habilita audio con interacción del usuario
      setAvisosActivados(true);
    } catch {
      setAvisosActivados(true);
    }
  }, []);

  /* ------------------------------- indicadores ------------------------------ */
  const hoy = hoyISO();
  const pedidosHoy = useMemo(() => pedidos.filter((p) => fechaRecepcion(p) === hoy), [pedidos, hoy]);
  const pendientes = useMemo(() => pedidos.filter((p) => PENDIENTES.has(p.estado)), [pedidos]);
  const confirmados = useMemo(() => pedidos.filter((p) => p.estado === "CONFIRMADO"), [pedidos]);
  const enReparto = useMemo(() => pedidos.filter((p) => p.estado === "EN_REPARTO"), [pedidos]);
  const entregados = useMemo(() => pedidos.filter((p) => p.estado === "ENTREGADO"), [pedidos]);
  const totalVentasConfirmadas = useMemo(
    () =>
      pedidos
        .filter((p) => VENTAS_CONFIRMADAS.has(p.estado))
        .reduce((suma, p) => suma + (Number(p.total) || 0), 0),
    [pedidos]
  );

  /* --------------------------------- filtros ------------------------------- */
  const pedidosFiltrados = useMemo(() => {
    const termino = buscar.trim().toLowerCase();
    return pedidos.filter((pedido) => {
      if (filtroFecha) {
        const recibido = fechaRecepcion(pedido);
        const entrega = pedido.fecha || "";
        if (recibido !== filtroFecha && entrega !== filtroFecha) return false;
      }
      if (filtroEstado && pedido.estado !== filtroEstado) return false;
      if (filtroComuna && !String(pedido.comuna || "").toLowerCase().includes(filtroComuna.toLowerCase())) return false;
      if (filtroRepartidor && !String(pedido.repartidor || "").toLowerCase().includes(filtroRepartidor.toLowerCase())) return false;
      if (filtroMedioPago && !String(pedido.medio_pago || "").toLowerCase().includes(filtroMedioPago.toLowerCase())) return false;
      if (filtroFormato) {
        const objetivo = filtroFormato.toLowerCase();
        const enProducto = String(pedido.producto || "").toLowerCase().includes(objetivo);
        const enLineas = (pedido.formatos || []).some(
          (f) =>
            String(f.formato || "").toLowerCase().includes(objetivo) ||
            (f.formato_kg != null && `${f.formato_kg} kg`.includes(objetivo)) ||
            (f.formato_kg != null && `${f.formato_kg}`.includes(objetivo.replace(/\s*kg/i, "")))
        );
        const enCategoria = String(pedido.categoria?.nombre || "").toLowerCase().includes(objetivo);
        if (!enProducto && !enLineas && !enCategoria) return false;
      }
      if (termino) {
        const campos = [
          pedido.pedido_id,
          pedido.numero_pedido,
          pedido.nombre,
          pedido.telefono,
          pedido.direccion,
          pedido.comuna,
          pedido.producto,
        ].map((v) => String(v || "").toLowerCase());
        if (!campos.some((c) => c.includes(termino))) return false;
      }
      return true;
    });
  }, [pedidos, filtroFecha, filtroEstado, filtroComuna, filtroRepartidor, filtroMedioPago, filtroFormato, buscar]);

  const hayFiltros = Boolean(
    filtroFecha || filtroEstado || filtroComuna || filtroRepartidor || filtroMedioPago || filtroFormato || buscar
  );
  const limpiarFiltros = () => {
    setFiltroFecha("");
    setFiltroEstado("");
    setFiltroComuna("");
    setFiltroRepartidor("");
    setFiltroMedioPago("");
    setFiltroFormato("");
    setBuscar("");
  };

  /* -------------------------------- acciones ------------------------------- */
  const actualizar = useCallback(async (id, payload, mensaje) => {
    setGuardando(true);
    setError(null);
    try {
      await actualizarPedido(id, payload);
      if (mensaje) setAviso(mensaje);
      await cargar(true);
      return true;
    } catch (err) {
      setError(err.message || "No se pudo actualizar el pedido.");
      return false;
    } finally {
      setGuardando(false);
    }
  }, [cargar]);

  const confirmar = (pedido) => actualizar(pedido.id, { estado: "CONFIRMADO" }, `Pedido ${pedido.pedido_id} actualizado a confirmado.`);
  const marcarEnReparto = (pedido) => actualizar(pedido.id, { estado: "EN_REPARTO" }, `Pedido ${pedido.pedido_id} en reparto.`);
  const marcarEntregado = (pedido) => actualizar(pedido.id, { estado: "ENTREGADO" }, `Pedido ${pedido.pedido_id} entregado.`);
  const cancelar = (pedido) => {
    if (pedido.estado === "CANCELADO") return;
    actualizar(pedido.id, { estado: "CANCELADO" }, `Pedido ${pedido.pedido_id} cancelado.`);
  };
  const asignarRepartidor = (pedido) => {
    const nombre = window.prompt("Nombre del repartidor:", pedido.repartidor || "");
    if (nombre === null) return;
    actualizar(pedido.id, { repartidor: nombre.trim() }, `Repartidor asignado a ${pedido.pedido_id}.`);
  };

  const ver = (pedido) => {
    setDetalle(pedido);
    setNuevos((prev) => {
      if (!prev.has(pedido.id)) return prev;
      const siguiente = new Set(prev);
      siguiente.delete(pedido.id);
      return siguiente;
    });
  };

  const abrirEdicion = (pedido) => {
    setEdicion({
      id: pedido.id,
      nombre: pedido.nombre || "",
      telefono: pedido.telefono || "",
      direccion: pedido.direccion || "",
      comuna: pedido.comuna || "",
      medio_pago: pedido.medio_pago || "",
      producto: pedido.producto || formatosDe(pedido),
      cantidad: pedido.cantidad || 1,
      fecha: pedido.fecha || "",
      observaciones: pedido.observaciones || pedido.notas || "",
      total: pedido.total ?? "",
      repartidor: pedido.repartidor || "",
      estado: pedido.estado || "RECIBIDO",
    });
  };

  const guardarEdicion = async (e) => {
    e.preventDefault();
    if (!edicion) return;
    const payload = {
      nombre: edicion.nombre,
      telefono: edicion.telefono,
      direccion: edicion.direccion,
      comuna: edicion.comuna,
      medio_pago: edicion.medio_pago,
      producto: edicion.producto,
      cantidad: Number(edicion.cantidad) || 1,
      fecha: edicion.fecha || null,
      observaciones: edicion.observaciones,
      total: edicion.total === "" ? 0 : Number(edicion.total) || 0,
      repartidor: edicion.repartidor,
      estado: edicion.estado,
    };
    const ok = await actualizar(edicion.id, payload, "Pedido actualizado.");
    if (ok) setEdicion(null);
  };

  /* ----------------------------- creación (extra) -------------------------- */
  const cambiarForm = (campo, valor) => setFormulario((actual) => ({ ...actual, [campo]: valor }));

  const crear = async (e) => {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      const payload = {
        nombre: formulario.nombre,
        direccion: formulario.direccion,
        telefono: formulario.telefono,
        comuna: formulario.comuna,
        cantidad: Number(formulario.cantidad) || 1,
        fecha: formulario.fecha || hoy,
        observaciones: formulario.observaciones,
      };
      if (formulario.correo) payload.correo = formulario.correo;
      if (formulario.categoria_id) payload.categoria_id = Number(formulario.categoria_id);
      if (formulario.producto) payload.producto = formulario.producto;
      if (formulario.medio_pago) payload.medio_pago = formulario.medio_pago;
      if (formulario.total !== "" && formulario.total != null) payload.total = Number(formulario.total) || 0;
      if (formulario.repartidor) payload.repartidor = formulario.repartidor;
      await crearPedido(payload);
      setAviso("Pedido registrado correctamente.");
      setFormulario(FORM_VACIO);
      await cargar(true);
    } catch (err) {
      setError(err.message || "No se pudo registrar el pedido.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight">Pedidos</h2>
            <p className="text-[var(--texto-suave)] text-sm">
              Central de pedidos recibidos por WhatsApp (Chatfuel) y registros del área operativa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={activarAvisos}
              disabled={avisosActivados}
              className="rounded-xl border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
            >
              {avisosActivados ? "Avisos activados" : "Activar avisos"}
            </button>
            <button
              type="button"
              onClick={() => cargar()}
              disabled={cargando}
              className="rounded-xl border border-[var(--borde)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60"
            >
              Actualizar
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard icono="calendario" etiqueta="Pedidos de hoy" valor={pedidosHoy.length} />
          <StatCard icono="reloj" etiqueta="Pendientes" valor={pendientes.length} />
          <StatCard icono="check" etiqueta="Confirmados" valor={confirmados.length} />
          <StatCard icono="camion" etiqueta="En reparto" valor={enReparto.length} />
          <StatCard icono="checkcheck" etiqueta="Entregados" valor={entregados.length} />
          <StatCard icono="moneda" etiqueta="Ventas confirmadas" valor={dinero(totalVentasConfirmadas)} />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--peligro)]/40 bg-[var(--peligro)]/10 px-4 py-3 text-sm text-[var(--peligro)]" role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <div className="rounded-xl border border-[var(--exito)]/40 bg-[var(--exito)]/10 px-4 py-3 text-sm text-[var(--exito)]" role="status">
          {aviso}
        </div>
      )}

      {/* ------------------------------- filtros ------------------------------ */}
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-2">
            <label htmlFor="pedidos-buscar" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Buscar</label>
            <input
              id="pedidos-buscar"
              type="search"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              placeholder="Nombre, teléfono, dirección, número de pedido..."
              className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm focus:border-[var(--naranja-brillo)] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="pedidos-fecha" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Fecha</label>
            <input id="pedidos-fecha" type="date" value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pedidos-estado" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Estado</label>
            <label htmlFor="pedidos-estado" className="sr-only">Filtrar por estado</label>
            <select id="pedidos-estado" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm">
              <option value="">Todos</option>
              {ESTADOS_FILTRO.map((e) => <option key={e} value={e}>{ESTADO_ETIQUETA[e]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pedidos-comuna" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Comuna</label>
            <input id="pedidos-comuna" value={filtroComuna} onChange={(e) => setFiltroComuna(e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pedidos-repartidor" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Repartidor</label>
            <input id="pedidos-repartidor" value={filtroRepartidor} onChange={(e) => setFiltroRepartidor(e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pedidos-medio-pago" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Medio de pago</label>
            <input id="pedidos-medio-pago" value={filtroMedioPago} onChange={(e) => setFiltroMedioPago(e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pedidos-formato" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Formato del cilindro</label>
            <input id="pedidos-formato" value={filtroFormato} onChange={(e) => setFiltroFormato(e.target.value)} placeholder="5 KG, 11 KG..." className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          {hayFiltros && (
            <div className="flex items-end">
              <button type="button" onClick={limpiarFiltros} className="rounded-xl border border-[var(--borde)] px-3 py-2 text-xs font-semibold hover:border-[var(--naranja-brillo)]">
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ------------------------------- creación ----------------------------- */}
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5">
        <h3 className="font-bold mb-3">Nuevo pedido</h3>
        <form onSubmit={crear} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Campo etiqueta="Cliente" valor={formulario.nombre} onChange={(v) => cambiarForm("nombre", v)} required />
          <Campo etiqueta="Teléfono" valor={formulario.telefono} onChange={(v) => cambiarForm("telefono", v)} />
          <Campo etiqueta="Correo" type="email" valor={formulario.correo} onChange={(v) => cambiarForm("correo", v)} />
          <Campo etiqueta="Comuna" valor={formulario.comuna} onChange={(v) => cambiarForm("comuna", v)} />
          <Campo etiqueta="Dirección" etiquetaAlias="Dirección de entrega" valor={formulario.direccion} onChange={(v) => cambiarForm("direccion", v)} required className="md:col-span-3" />
          <Campo etiqueta="Medio de pago" valor={formulario.medio_pago} onChange={(v) => cambiarForm("medio_pago", v)} />
          <Campo etiqueta="Formato / producto" valor={formulario.producto} onChange={(v) => cambiarForm("producto", v)} placeholder="2x5 kg + 1x11 kg" />
          <Campo etiqueta="Cantidad" type="number" min="1" valor={formulario.cantidad} onChange={(v) => cambiarForm("cantidad", v)} />
          <Campo etiqueta="Fecha" etiquetaAlias="Fecha de entrega" type="date" valor={formulario.fecha} onChange={(v) => cambiarForm("fecha", v)} />
          <Campo etiqueta="Total" type="number" min="0" step="1" valor={formulario.total} onChange={(v) => cambiarForm("total", v)} placeholder="0" />
          <Campo etiqueta="Repartidor" valor={formulario.repartidor} onChange={(v) => cambiarForm("repartidor", v)} />
          {categorias.length > 0 && (
            <div>
              <label htmlFor="pedido-categoria" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Categoría</label>
              <select id="pedido-categoria" value={formulario.categoria_id} onChange={(e) => cambiarForm("categoria_id", e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm">
                <option value="">Detectar por formato</option>
                {categorias.map((cat) => <option key={cat.id} value={cat.id}>{cat.nombre}</option>)}
              </select>
            </div>
          )}
          <div className="md:col-span-3">
            <label htmlFor="pedido-observaciones" className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Observaciones</label>
            <textarea id="pedido-observaciones" rows={2} value={formulario.observaciones} onChange={(e) => cambiarForm("observaciones", e.target.value)} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
          </div>
          <div className="md:col-span-3">
            <button type="submit" disabled={guardando} className="rounded-xl border border-[var(--borde)] bg-[var(--naranja-brillo)] px-4 py-2 text-sm font-semibold disabled:opacity-60">
              Registrar pedido
            </button>
          </div>
        </form>
      </div>

      {/* ------------------------------- tabla -------------------------------- */}
      <div className="rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-bold">Pedidos</h3>
          <span className="text-xs font-medium text-[var(--texto-suave)] uppercase tracking-wider">
            {pedidosFiltrados.length} registro{pedidosFiltrados.length !== 1 ? "s" : ""}
            {hayFiltros ? ` de ${pedidos.length}` : ""}
          </span>
        </div>

        {cargando && <p className="text-sm text-[var(--texto-suave)]">Cargando pedidos...</p>}

        {!cargando && pedidos.length === 0 && (
          <EmptyState icono="tabla" titulo="Sin pedidos registrados" mensaje="Aún no hay pedidos. Los que lleguen por WhatsApp aparecerán aquí." />
        )}

        {!cargando && pedidos.length > 0 && pedidosFiltrados.length === 0 && (
          <EmptyState icono="buscar" titulo="Sin resultados" mensaje="Ajusta los filtros o la búsqueda." />
        )}

        {pedidosFiltrados.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--borde)] text-[var(--texto-suave)] text-left">
                  <th className="pb-2 font-semibold">N° pedido</th>
                  <th className="pb-2 font-semibold">Recibido</th>
                  <th className="pb-2 font-semibold">Cliente</th>
                  <th className="pb-2 font-semibold">Teléfono</th>
                  <th className="pb-2 font-semibold">Formato</th>
                  <th className="pb-2 font-semibold text-right">Cantidad</th>
                  <th className="pb-2 font-semibold">Dirección</th>
                  <th className="pb-2 font-semibold">Comuna</th>
                  <th className="pb-2 font-semibold">Medio pago</th>
                  <th className="pb-2 font-semibold text-right">Total</th>
                  <th className="pb-2 font-semibold">Repartidor</th>
                  <th className="pb-2 font-semibold text-center">Estado</th>
                  <th className="pb-2 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {pedidosFiltrados.map((pedido) => {
                  const estadoClase = ESTADO_CLASE[pedido.estado] || "border-transparent text-[var(--texto-suave)]";
                  const esNuevo = nuevos.has(pedido.id);
                  const claseNuevo = esNuevo ? "bg-[var(--naranja-brillo)]/10 ring-1 ring-inset ring-[var(--naranja-brillo)] animate-pulse" : "";
                  const wa = telefonoWhatsApp(pedido.telefono);
                  const waUrl = wa
                    ? `${wa}?text=${encodeURIComponent(`Hola ${pedido.nombre || ""}, le contactamos por su pedido ${pedido.pedido_id || ""} de JorgeGas.`.trim())}`
                    : null;
                  return (
                    <tr key={pedido.id ?? pedido.pedido_id} className={`border-b border-[var(--borde)]/50 ${claseNuevo}`}>
                      <td className="py-2.5 font-mono text-xs font-bold">
                        {pedido.pedido_id || `#${pedido.id}`}
                        {esNuevo && <span className="ml-1 rounded bg-[var(--naranja-brillo)] px-1 py-0.5 text-[8px] font-black uppercase text-white">Nuevo</span>}
                      </td>
                      <td className="py-2.5 text-xs">
                        <div>{fechaRecepcion(pedido) ? formatearFecha(fechaRecepcion(pedido)) : "—"}</div>
                        <div className="text-[10px] text-[var(--texto-suave)]">{horaRecepcion(pedido)}</div>
                      </td>
                      <td className="py-2.5 font-medium">{pedido.nombre || pedido.cliente_nombre || "—"}</td>
                      <td className="py-2.5 text-xs">{pedido.telefono || "—"}</td>
                      <td className="py-2.5 text-xs">{formatosDe(pedido)}</td>
                      <td className="py-2.5 text-right font-mono">{pedido.cantidad ?? "—"}</td>
                      <td className="py-2.5 text-xs max-w-[180px] truncate" title={pedido.direccion}>{pedido.direccion || "—"}</td>
                      <td className="py-2.5 text-xs">{pedido.comuna || "—"}</td>
                      <td className="py-2.5 text-xs">{pedido.medio_pago || "—"}</td>
                      <td className="py-2.5 text-right font-mono">{dinero(pedido.total)}</td>
                      <td className="py-2.5 text-xs">{pedido.repartidor || "—"}</td>
                      <td className="py-2.5 text-center">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${estadoClase}`}>
                          {ESTADO_ETIQUETA[pedido.estado] || pedido.estado}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <BotonAccion onClick={() => ver(pedido)}>Ver</BotonAccion>
                          {pedido.estado !== "CONFIRMADO" && pedido.estado !== "EN_REPARTO" && pedido.estado !== "ENTREGADO" && pedido.estado !== "CANCELADO" && (
                            <>
                              <BotonAccion onClick={() => confirmar(pedido)} disabled={guardando}>Confirmar</BotonAccion>
                              <BotonAccion onClick={() => confirmar(pedido)} disabled={guardando} className="sr-only">Confirmado</BotonAccion>
                            </>
                          )}
                          <BotonAccion onClick={() => abrirEdicion(pedido)}>Editar</BotonAccion>
                          <BotonAccion onClick={() => asignarRepartidor(pedido)} disabled={guardando}>Asignar repartidor</BotonAccion>
                          {pedido.estado !== "EN_REPARTO" && pedido.estado !== "ENTREGADO" && pedido.estado !== "CANCELADO" && (
                            <BotonAccion onClick={() => marcarEnReparto(pedido)} disabled={guardando}>En reparto</BotonAccion>
                          )}
                          {pedido.estado !== "ENTREGADO" && pedido.estado !== "CANCELADO" && (
                            <BotonAccion onClick={() => marcarEntregado(pedido)} disabled={guardando}>Entregado</BotonAccion>
                          )}
                          {pedido.estado !== "CANCELADO" && pedido.estado !== "ENTREGADO" && (
                            <BotonAccion onClick={() => cancelar(pedido)} disabled={guardando} className="text-[var(--peligro)]">Cancelar</BotonAccion>
                          )}
                          {waUrl && (
                            <a href={waUrl} target="_blank" rel="noreferrer noopener" className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)]">
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ------------------------------- detalle ------------------------------ */}
      {detalle && (
        <Modal onClose={() => setDetalle(null)} titulo={`Pedido ${detalle.pedido_id || `#${detalle.id}`}`}>
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {[
              ["Número de pedido", detalle.pedido_id || `#${detalle.id}`],
              ["Hora de recepción", `${fechaRecepcion(detalle) ? formatearFecha(fechaRecepcion(detalle)) : "—"} ${horaRecepcion(detalle)}`],
              ["Cliente", detalle.nombre || "—"],
              ["Teléfono", detalle.telefono || "—"],
              ["Correo", detalle.correo || "—"],
              ["Formato", formatosDe(detalle)],
              ["Cantidad", detalle.cantidad ?? "—"],
              ["Dirección", detalle.direccion || "—"],
              ["Comuna", detalle.comuna || "—"],
              ["Medio de pago", detalle.medio_pago || "—"],
              ["Total", dinero(detalle.total)],
              ["Repartidor", detalle.repartidor || "—"],
              ["Estado", ESTADO_ETIQUETA[detalle.estado] || detalle.estado],
              ["Origen", `${detalle.origen || "—"} · ${detalle.canal || ""}`.trim()],
              ["Observaciones", detalle.observaciones || detalle.notas || "—"],
            ].map(([etiqueta, valor]) => (
              <div key={etiqueta}>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--texto-suave)]">{etiqueta}</dt>
                <dd className="mt-0.5 break-words">{valor}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}

      {/* ------------------------------- edición ------------------------------ */}
      {edicion && (
        <Modal onClose={() => setEdicion(null)} titulo={`Editar ${edicion.nombre || "pedido"}`}>
          <form onSubmit={guardarEdicion} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Campo etiqueta="Cliente" valor={edicion.nombre} onChange={(v) => setEdicion((x) => ({ ...x, nombre: v }))} required />
            <Campo etiqueta="Teléfono" valor={edicion.telefono} onChange={(v) => setEdicion((x) => ({ ...x, telefono: v }))} />
            <Campo etiqueta="Comuna" valor={edicion.comuna} onChange={(v) => setEdicion((x) => ({ ...x, comuna: v }))} />
            <Campo etiqueta="Dirección" valor={edicion.direccion} onChange={(v) => setEdicion((x) => ({ ...x, direccion: v }))} className="md:col-span-3" />
            <Campo etiqueta="Medio de pago" valor={edicion.medio_pago} onChange={(v) => setEdicion((x) => ({ ...x, medio_pago: v }))} />
            <Campo etiqueta="Formato / producto" valor={edicion.producto} onChange={(v) => setEdicion((x) => ({ ...x, producto: v }))} />
            <Campo etiqueta="Cantidad" type="number" min="1" valor={edicion.cantidad} onChange={(v) => setEdicion((x) => ({ ...x, cantidad: v }))} />
            <Campo etiqueta="Fecha" type="date" valor={edicion.fecha || ""} onChange={(v) => setEdicion((x) => ({ ...x, fecha: v }))} />
            <Campo etiqueta="Total" type="number" min="0" valor={edicion.total} onChange={(v) => setEdicion((x) => ({ ...x, total: v }))} />
            <Campo etiqueta="Repartidor" valor={edicion.repartidor} onChange={(v) => setEdicion((x) => ({ ...x, repartidor: v }))} />
            <div>
              <label className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Estado</label>
              <select value={edicion.estado} onChange={(e) => setEdicion((x) => ({ ...x, estado: e.target.value }))} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm">
                {ESTADOS_FILTRO.map((e) => <option key={e} value={e}>{ESTADO_ETIQUETA[e]}</option>)}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[var(--texto-suave)] mb-1">Observaciones</label>
              <textarea rows={2} value={edicion.observaciones} onChange={(e) => setEdicion((x) => ({ ...x, observaciones: e.target.value }))} className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm" />
            </div>
            <div className="md:col-span-3 flex items-center gap-2">
              <button type="submit" disabled={guardando} className="rounded-xl border border-[var(--borde)] bg-[var(--naranja-brillo)] px-4 py-2 text-sm font-semibold disabled:opacity-60">Guardar</button>
              <button type="button" onClick={() => setEdicion(null)} className="rounded-xl border border-[var(--borde)] px-4 py-2 text-sm font-semibold">Cancelar</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Campo({ etiqueta, etiquetaAlias, valor, onChange, type = "text", required, className = "", placeholder, min, step }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-medium text-[var(--texto-suave)] mb-1">{etiqueta}</label>
      {etiquetaAlias && <label htmlFor={id} className="sr-only">{etiquetaAlias}</label>}
      <input
        id={id}
        type={type}
        value={valor ?? ""}
        required={required}
        min={min}
        step={step}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-[var(--borde)] bg-[var(--fondo)] px-3 py-2 text-sm focus:border-[var(--naranja-brillo)] focus:outline-none"
      />
    </div>
  );
}

function BotonAccion({ children, onClick, disabled, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)] disabled:opacity-60 ${className}`}
    >
      {children}
    </button>
  );
}

function Modal({ titulo, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-12 overflow-y-auto" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-base font-bold">{titulo}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--naranja-brillo)]">
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
