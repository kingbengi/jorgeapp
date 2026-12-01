import { useEffect, useMemo, useState } from "react";
import { API_ORIGIN, actualizarMiPerfil, elegibilidad, historialCargos, misCertificados } from "../api";
import AsistenciaDiaria from "../components/AsistenciaDiaria";
import PersonalAsistencia from "../components/PersonalAsistencia";
import Icon from "../components/game/Icon";
import {
  AchievementBadge,
  EmptyState,
  LevelBadge,
  LoadingSkeleton,
  MissionCard,
  PJGWallet,
  RankFrame,
  StatCard,
  XPProgressBar,
} from "../components/game/Basicos";
import {
  RANGOS,
  esAdmin,
  esGustavo,
  formatearFecha,
  formatearFechaHora,
  iniciales,
  rangoVisual,
} from "../game/config";

const CARGOS = {
  BODEGUERO: "Bodeguero",
  SUBENCARGADO_BODEGA: "Subencargado de Bodega",
  ENCARGADO_BODEGA: "Encargado de Bodega",
  MECANICO: "Mecánico",
};

const INDICADORES = [
  { clave: "xp", etiqueta: "Experiencia", icono: "xp" },
  { clave: "pjg", etiqueta: "Gas Coins", icono: "moneda" },
  { clave: "capacitaciones_completadas", etiqueta: "Capacitaciones", icono: "libro" },
  { clave: "desempeño", etiqueta: "Desempeño", icono: "objetivo", sufijo: "%" },
];

const ETIQUETA_EVENTO = {
  XP_OTORGADO: "XP ganada",
  MOVIMIENTO_REGISTRADO: "Movimiento registrado",
  INVENTARIO_INICIAL: "Inventario inicial registrado",
  CONTEO_BODEGA: "Conteo de bodega registrado",
  ASISTENCIA_DIARIA: "Asistencia diaria reportada",
  CAMION_RECARGA: "Recarga de camión registrada",
  CAMION_DESCARGA: "Descarga de camión registrada",
  MISSION_COMPLETADA: "Misión completada",
  BADGE_OTORGADO: "Insignia obtenida",
};

const etiquetaCargo = (codigo, usuario) =>
  esAdmin(usuario) ? "Encargado del programa" : CARGOS[codigo] || codigo || "Cargo no registrado";

const etiquetaIndicador = (clave) =>
  INDICADORES.find((item) => item.clave === clave)?.etiqueta || clave;

function etiquetaEvento(evento) {
  if (evento?.descripcion) return evento.descripcion;
  const base = ETIQUETA_EVENTO[evento?.tipo] || "Actividad registrada";
  return evento?.origen_tipo ? `${base} · ${evento.origen_tipo}` : base;
}

function iconoEvento(tipo) {
  if (tipo === "BADGE_OTORGADO") return "medalla";
  if (tipo === "MISSION_COMPLETADA") return "objetivo";
  if (tipo === "MOVIMIENTO_REGISTRADO") return "caja";
  if (tipo === "CONTEO_BODEGA") return "caja";
  if (tipo === "ASISTENCIA_DIARIA") return "reloj";
  if (tipo === "CAMION_RECARGA" || tipo === "CAMION_DESCARGA") return "camion";
  return "chispa";
}

function Indicador({ config, valor, umbral }) {
  const actual = Number(valor || 0);
  const minimo = Number(umbral || 0);
  const porcentaje = minimo > 0 ? Math.min(100, Math.round((actual * 100) / minimo)) : 100;
  const cumple = actual >= minimo;

  return (
    <div className="jg-indicador">
      <div className="jg-indicador__head">
        <span className="jg-row" style={{ gap: 6 }}>
          <Icon name={config.icono} size={15} />
          {config.etiqueta}
        </span>
        <strong className="jg-num">
          {actual.toLocaleString("es-CL")}
          {config.sufijo || ""}
        </strong>
      </div>
      <div
        className="jg-barra"
        role="progressbar"
        aria-label={`${config.etiqueta}: ${actual} de ${minimo}`}
        aria-valuenow={porcentaje}
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span style={{ width: `${porcentaje}%` }} />
      </div>
      <small className="jg-indicador__meta">
        Mínimo {minimo.toLocaleString("es-CL")}
        {config.sufijo || ""} · {cumple ? "Meta alcanzada" : `Faltan ${Math.max(minimo - actual, 0).toLocaleString("es-CL")}`}
      </small>
    </div>
  );
}

async function normalizarFotoParaSubida(archivo) {
  const tipo = (archivo?.type || "").toLowerCase();
  const nombre = (archivo?.name || "").toLowerCase();
  const esImagen = tipo.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp)$/i.test(nombre);
  if (!esImagen) return archivo;
  // HEIC/HEIF no se puede decodificar de forma confiable en navegador; se envía tal cual.
  if (/heic|heif/i.test(tipo) || /\.(heic|heif)$/i.test(nombre)) return archivo;
  try {
    const bitmap = await createImageBitmap(archivo);
    const max = 1280;
    const escala = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const ancho = Math.max(1, Math.round(bitmap.width * escala));
    const alto = Math.max(1, Math.round(bitmap.height * escala));
    const canvas = document.createElement("canvas");
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, ancho, alto);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) return archivo;
    const nombre = (archivo.name || "foto").replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nombre, { type: "image/jpeg" });
  } catch {
    return archivo;
  }
}

export default function Perfil({ datos, usuario, cargando, error, onRecargar }) {
  const [extra, setExtra] = useState({ cargos: [], certificados: [], elegibilidad: null });
  const [cargandoExtra, setCargandoExtra] = useState(true);
  const [formBienvenida, setFormBienvenida] = useState({
    nombre: "",
    telefono: "",
    fecha_nacimiento: "",
  });
  const [guardandoBienvenida, setGuardandoBienvenida] = useState(false);
  const [mensajeBienvenida, setMensajeBienvenida] = useState(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [seccion, setSeccion] = useState("perfil");

  useEffect(() => {
    let activo = true;
    Promise.allSettled([historialCargos(), misCertificados(), elegibilidad()]).then(
      ([cargos, certificados, eleg]) => {
        if (!activo) return;
        setExtra({
          cargos: cargos.status === "fulfilled" ? (cargos.value?.results ?? cargos.value ?? []) : [],
          certificados:
            certificados.status === "fulfilled"
              ? (certificados.value?.results ?? certificados.value ?? [])
              : [],
          elegibilidad: eleg.status === "fulfilled" ? eleg.value : null,
        });
        setCargandoExtra(false);
      }
    );
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    setFormBienvenida({
      nombre: usuario?.nombre || "",
      telefono: usuario?.telefono || "",
      fecha_nacimiento: usuario?.fecha_nacimiento || "",
    });
  }, [usuario?.nombre, usuario?.telefono, usuario?.fecha_nacimiento]);

  const perfil = datos?.perfil || {};
  const progreso = perfil.progreso_nivel || {};
  const rango = rangoVisual(perfil.nivel, perfil.rango);
  const nombre = perfil.usuario_nombre || usuario?.nombre || perfil.nombre || "Trabajador";
  const cargo = etiquetaCargo(perfil.cargo_efectivo || perfil.cargo_codigo, usuario);
  const insignias = datos?.insignias || [];
  const conseguidas = datos?.insigniasConseguidas || [];
  const eventos = datos?.eventos || [];
  const roles = usuario?.roles || [];
  const gustavo = esGustavo(usuario);
  const bienvenidaCompleta = Boolean(
    (usuario?.nombre || "").trim() && usuario?.fecha_nacimiento && usuario?.email
  );
  const fotoPerfilRaw = usuario?.foto || "";
  const fotoPerfil = fotoPerfilRaw
    ? fotoPerfilRaw.startsWith("http")
      ? fotoPerfilRaw
      : `${API_ORIGIN}${fotoPerfilRaw.startsWith("/") ? "" : "/"}${fotoPerfilRaw}`
    : "";

  const conseguidasMap = useMemo(
    () => new Map(conseguidas.map((c) => [Number(c.insignia?.id), c])),
    [conseguidas]
  );

  const actividadReciente = useMemo(
    () =>
      [...eventos]
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
        .slice(0, 6),
    [eventos]
  );

  if (cargando) return <LoadingSkeleton lineas={5} />;
  if (error) return <EmptyState icono="alerta" titulo="No se pudo cargar el perfil" mensaje={error} />;

  const movimientos = eventos.filter((e) => e.tipo === "MOVIMIENTO_REGISTRADO").length;
  const misionesCompletadas = eventos.filter((e) => e.tipo === "MISSION_COMPLETADA").length;
  const eleg = extra.elegibilidad;
  const faltantes = (eleg?.indicadores_faltantes || []).map(etiquetaIndicador);

  const nivelActual = Number(perfil.nivel || 1);
  const siguienteNivel = Number(progreso.nivel_siguiente || 0);
  const rangoSiguiente = siguienteNivel
    ? RANGOS.find((item) => item.nivel === siguienteNivel) || rangoVisual(siguienteNivel)
    : null;
  const xpActual = Number(progreso.xp_actual ?? perfil.xp ?? 0);
  const xpSiguiente = progreso.xp_siguiente != null ? Number(progreso.xp_siguiente) : null;
  const xpFaltante = xpSiguiente != null ? Math.max(xpSiguiente - xpActual, 0) : 0;
  const cursosCompletados = datos?.resumenCap?.completados;

  const misiones = useMemo(() => {
    const lista = Array.isArray(datos?.misiones) ? datos.misiones : [];
    return [...lista]
      .map((m) => ({
        ...m,
        actual: Number(m.actual ?? 0),
        objetivo: Math.max(Number(m.objetivo ?? 1), 1),
        completada: Boolean(m.completada),
      }))
      .sort((a, b) => {
        if (a.completada !== b.completada) return a.completada ? 1 : -1;
        const pa = a.objetivo ? a.actual / a.objetivo : 0;
        const pb = b.objetivo ? b.actual / b.objetivo : 0;
        return pb - pa;
      });
  }, [datos?.misiones]);

  const misionesCompletadasTotal = misiones.filter((m) => m.completada).length;
  const misionesPendientes = misiones.filter((m) => !m.completada);
  const siguienteMision = misionesPendientes[0] || null;
  const insigniasBloqueadas = Math.max(insignias.length - conseguidas.length, 0);
  const progresoInsignias = insignias.length
    ? Math.round((conseguidas.length * 100) / insignias.length)
    : 0;
  const progresoMisiones = misiones.length
    ? Math.round((misionesCompletadasTotal * 100) / misiones.length)
    : 0;

  const edadFormulario = (() => {
    if (!formBienvenida.fecha_nacimiento) return null;
    const nacimiento = new Date(`${formBienvenida.fecha_nacimiento}T00:00:00`);
    if (Number.isNaN(nacimiento.getTime())) return null;
    const hoy = new Date();
    let edad = hoy.getFullYear() - nacimiento.getFullYear();
    const mes = hoy.getMonth() - nacimiento.getMonth();
    if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) edad -= 1;
    return edad >= 0 ? edad : null;
  })();

  const guardarBienvenida = async (event) => {
    event.preventDefault();
    setMensajeBienvenida(null);
    setGuardandoBienvenida(true);
    try {
      const respuesta = await actualizarMiPerfil({
        nombre: formBienvenida.nombre.trim(),
        telefono: formBienvenida.telefono.trim(),
        fecha_nacimiento: formBienvenida.fecha_nacimiento || null,
      });
      const recompensa = respuesta?.recompensa_bienvenida;
      if (recompensa?.otorgado) {
        setMensajeBienvenida({
          tipo: "exito",
          texto: `¡Perfil completado! Recibiste +${recompensa.xp} XP y +${recompensa.pjg} PJG.`,
        });
      } else {
        setMensajeBienvenida({
          tipo: "ok",
          texto: "Información de bienvenida guardada correctamente.",
        });
      }
      await onRecargar?.();
    } catch (err) {
      setMensajeBienvenida({
        tipo: "error",
        texto: err?.message || "No se pudo guardar tu información de bienvenida.",
      });
    } finally {
      setGuardandoBienvenida(false);
    }
  };

  const subirFoto = async (event) => {
    const archivoOriginal = event.target.files?.[0];
    event.target.value = "";
    if (!archivoOriginal) return;
    const tipo = (archivoOriginal.type || "").toLowerCase();
    const nombreArchivo = (archivoOriginal.name || "").toLowerCase();
    const pareceImagen = tipo.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp)$/i.test(nombreArchivo);
    if (tipo && !tipo.startsWith("image/")) {
      setMensajeBienvenida({ tipo: "error", texto: "Selecciona un archivo de imagen válido." });
      return;
    }
    if (!tipo && !pareceImagen) {
      setMensajeBienvenida({ tipo: "error", texto: "Selecciona un archivo de imagen válido." });
      return;
    }
    setSubiendoFoto(true);
    setMensajeBienvenida(null);
    try {
      const archivo = await normalizarFotoParaSubida(archivoOriginal);
      if (archivo.size > 5 * 1024 * 1024) {
        setMensajeBienvenida({ tipo: "error", texto: "La foto no puede superar 5 MB." });
        return;
      }
      const form = new FormData();
      form.append("foto", archivo);
      // Enviamos nombre actual para cumplir validación del serializer si es requerido.
      form.append("nombre", (usuario?.nombre || formBienvenida.nombre || "").trim());
      form.append("telefono", (formBienvenida.telefono || "").trim());
      if (formBienvenida.fecha_nacimiento) form.append("fecha_nacimiento", formBienvenida.fecha_nacimiento);
      await actualizarMiPerfil(form);
      setMensajeBienvenida({ tipo: "ok", texto: "Foto de perfil actualizada." });
      await onRecargar?.();
    } catch (err) {
      setMensajeBienvenida({ tipo: "error", texto: err?.message || "No se pudo subir la foto." });
    } finally {
      setSubiendoFoto(false);
    }
  };

  return (
    <>
      <section className="jg-card jg-card--glow jg-anim-entrar jg-personaje-hero">
        <div className="jg-ficha jg-personaje-ficha">
          <div className="jg-ficha__identidad jg-personaje-identidad">
            <RankFrame rango={{ nivel: nivelActual, nombre: rango.nombre }}>
              <div className="jg-avatar jg-ficha__avatar" style={{ position: "relative", overflow: "hidden" }}>
                {fotoPerfil ? (
                  <img src={fotoPerfil} alt={`Foto de ${nombre}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  iniciales(nombre)
                )}
              </div>
            </RankFrame>
            <div className="jg-row" style={{ justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
              <label className="jg-btn jg-btn--ghost jg-personaje-foto-btn">
                <Icon name="camara" size={15} />
                {subiendoFoto ? "Subiendo..." : "Tomar foto"}
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={subirFoto}
                  disabled={subiendoFoto}
                  style={{ display: "none" }}
                />
              </label>
              <label className="jg-btn jg-btn--ghost jg-personaje-foto-btn">
                <Icon name="galeria" size={15} />
                {subiendoFoto ? "Subiendo..." : fotoPerfil ? "Cambiar desde galería" : "Elegir de galería"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={subirFoto}
                  disabled={subiendoFoto}
                  style={{ display: "none" }}
                />
              </label>
            </div>
            <small className="jg-muted" style={{ fontSize: "0.7rem", margin: 0, textAlign: "center", maxWidth: 280 }}>
              En el celular, «Tomar foto» abre la cámara; en escritorio abre el selector de archivos.
            </small>
            {mensajeBienvenida && (
              <p className="jg-muted" style={{ fontSize: "0.75rem", margin: 0, textAlign: "center", maxWidth: 280 }}>
                {mensajeBienvenida.texto}
              </p>
            )}
            <p className="jg-section-title" style={{ marginBottom: 4 }}>
              {esAdmin(usuario) ? "Centro de mando" : "Mi personaje"}
            </p>
            <h2 style={{ fontSize: "1.7rem", lineHeight: 1.1 }}>{nombre}</h2>
            <p className="jg-muted" style={{ fontSize: "0.82rem", marginTop: 4 }}>{usuario?.email}</p>

            <div className="jg-ficha__rol" style={{ marginTop: 10 }}>
              <LevelBadge nivel={nivelActual} rango={perfil.rango} />
              <span className={`jg-chip ${esAdmin(usuario) ? "jg-chip--oro" : ""}`}>
                <Icon name={esAdmin(usuario) ? "escudo" : "caja"} size={13} /> {cargo}
              </span>
              {roles.map((rol) => (
                <span key={rol} className="jg-chip">{rol}</span>
              ))}
              {usuario?.debe_cambiar_password && (
                <span className="jg-chip jg-chip--peligro">
                  <Icon name="candado" size={13} /> Contraseña temporal
                </span>
              )}
            </div>

            <div className="jg-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10, marginTop: 16, width: "100%", maxWidth: 360 }}>
              <div className="jg-card" style={{ padding: "12px 10px", textAlign: "center" }}>
                <div className="jg-muted" style={{ fontSize: "0.68rem", textTransform: "uppercase", letterSpacing: ".04em" }}>Nivel</div>
                <strong className="jg-num" style={{ fontSize: "1.35rem", color: "var(--naranja-brillo)" }}>{nivelActual}</strong>
              </div>
              <div className="jg-card" style={{ padding: "12px 10px", textAlign: "center" }}>
                <div className="jg-muted" style={{ fontSize: "0.68rem", textTransform: "uppercase", letterSpacing: ".04em" }}>XP</div>
                <strong className="jg-num" style={{ fontSize: "1.35rem", color: "#C4B5FD" }}>{Number(perfil.xp || 0).toLocaleString("es-CL")}</strong>
              </div>
              <div className="jg-card" style={{ padding: "12px 10px", textAlign: "center" }}>
                <div className="jg-muted" style={{ fontSize: "0.68rem", textTransform: "uppercase", letterSpacing: ".04em" }}>PJG</div>
                <strong className="jg-num" style={{ fontSize: "1.35rem", color: "#FFC107" }}>{Number(perfil.monedas_gas_coin || 0).toLocaleString("es-CL")}</strong>
              </div>
            </div>

            <div className="jg-personaje-rango" style={{ "--rango-color": rango.color, marginTop: 14, width: "100%", maxWidth: 360 }}>
              <div className="jg-personaje-rango__actual">
                <span className="jg-muted">Rango actual</span>
                <strong style={{ color: rango.color }}>{rango.nombre}</strong>
                <small className="jg-muted">Nivel {nivelActual}</small>
              </div>
              <div className="jg-personaje-rango__flecha" aria-hidden="true">
                <Icon name="flecha" size={18} />
              </div>
              <div className="jg-personaje-rango__siguiente">
                <span className="jg-muted">Próximo rango</span>
                <strong>{rangoSiguiente ? rangoSiguiente.nombre : "Máximo alcanzado"}</strong>
                <small className="jg-muted">
                  {rangoSiguiente ? `Nivel ${rangoSiguiente.nivel}` : "Has llegado al tope"}
                </small>
              </div>
            </div>

            <p className="jg-nota-legal" style={{ textAlign: "left", maxWidth: 360, marginTop: 12 }}>
              {esAdmin(usuario)
                ? <>Tu rol es <strong>Encargado del programa</strong>: gestionas la operación general. El rango/XP muestra tu progreso en el sistema, no otorga permisos extra.</>
                : <>El <strong>rango</strong> representa tu progresión. Tu <strong>cargo</strong> y <strong>permisos</strong> son gestionados por administración.</>}
            </p>
          </div>

          <div className="jg-personaje-panel">
            <div className="jg-grid jg-grid--stats jg-personaje-stats">
              <StatCard icono="xp" etiqueta="Experiencia" valor={Number(perfil.xp || 0).toLocaleString("es-CL")} nota="XP acumulada" color="rgba(139,92,246,.2)" fondo="rgba(139,92,246,.14)" textoColor="#C4B5FD" />
              <StatCard icono="moneda" etiqueta="Puntos Jorge Gas" valor={Number(perfil.monedas_gas_coin || 0).toLocaleString("es-CL")} nota="Saldo disponible" color="rgba(255,193,7,.2)" fondo="rgba(255,193,7,.12)" textoColor="#FFC107" />
              <StatCard icono="medalla" etiqueta="Insignias" valor={conseguidas.length} nota={`${insignias.length} en catálogo`} color="rgba(255,107,0,.2)" fondo="rgba(255,107,0,.12)" textoColor="#FF9500" />
              <StatCard icono="check" etiqueta="Movimientos" valor={movimientos} nota="Registrados por ti" color="rgba(34,197,94,.2)" fondo="rgba(34,197,94,.12)" textoColor="#22C55E" />
            </div>

            <div className="jg-seccion jg-personaje-progreso">
              <div className="jg-row" style={{ justifyContent: "space-between", marginBottom: 10, flexWrap: "wrap" }}>
                <p className="jg-section-title" style={{ margin: 0 }}>Progreso de rango</p>
                <span className="jg-chip jg-chip--xp">
                  {xpSiguiente != null ? `Faltan ${xpFaltante.toLocaleString("es-CL")} XP` : "Rango máximo"}
                </span>
              </div>
              <XPProgressBar progreso={progreso} />
              <div className="jg-personaje-progreso__meta">
                <span className="jg-chip"><Icon name="star" size={14} /> Nivel {nivelActual}</span>
                <span className="jg-chip"><Icon name="trofeo" size={14} /> {rango.nombre}</span>
                {rangoSiguiente && (
                  <span className="jg-chip jg-chip--oro">
                    <Icon name="flecha" size={14} /> Próximo: {rangoSiguiente.nombre}
                  </span>
                )}
                {cursosCompletados != null && (
                  <span className="jg-chip"><Icon name="libro" size={14} /> {cursosCompletados} cursos completados</span>
                )}
              </div>
              <div style={{ marginTop: 14 }}>
                <PJGWallet saldo={perfil.monedas_gas_coin || 0} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {gustavo && (
        <div className="jg-card jg-panel">
          <div
            className="flex gap-1 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-1"
            role="tablist"
            aria-label="Secciones del perfil"
          >
            {[
              { id: "perfil", etiqueta: "Mi perfil", icono: "usuario" },
              { id: "personal", etiqueta: "Personal", icono: "usuarios" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={seccion === tab.id}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setSeccion(tab.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                  seccion === tab.id
                    ? "bg-[var(--degradado-naranja)] text-white"
                    : "text-[var(--texto-suave)]"
                }`}
              >
                <Icon name={tab.icono} size={14} /> {tab.etiqueta}
              </button>
            ))}
          </div>
        </div>
      )}

      {gustavo && seccion === "personal" ? (
        <div id="panel-personal" role="tabpanel" aria-labelledby="tab-personal">
          <PersonalAsistencia />
        </div>
      ) : (
        <div id="panel-perfil" role="tabpanel" aria-labelledby="tab-perfil">
      <AsistenciaDiaria onGuardado={onRecargar} />

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Información de bienvenida</h2>
            <span className="jg-panel__sub">
              Cuéntanos quién eres para personalizar tu experiencia. Completa estos datos y recibe una recompensa.
            </span>
          </div>
          <span className={`jg-chip ${bienvenidaCompleta ? "jg-chip--exito" : "jg-chip--oro"}`}>
            <Icon name={bienvenidaCompleta ? "check" : "moneda"} size={14} />
            {bienvenidaCompleta ? "Completada" : "+20 XP · +10 PJG"}
          </span>
        </div>

        {mensajeBienvenida && (
          <p
            className="jg-aviso"
            style={{
              marginBottom: 16,
              borderColor:
                mensajeBienvenida.tipo === "error"
                  ? "rgba(239,68,68,.35)"
                  : "rgba(34,197,94,.35)",
            }}
          >
            {mensajeBienvenida.texto}
          </p>
        )}

        <form onSubmit={guardarBienvenida} className="jg-grid" style={{ gap: 16 }}>
          <div className="jg-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
            <label className="jg-field">
              <span>Nombre</span>
              <input
                className="jg-input"
                type="text"
                value={formBienvenida.nombre}
                onChange={(e) => setFormBienvenida((f) => ({ ...f, nombre: e.target.value }))}
                placeholder="Tu nombre"
                required
              />
            </label>

            <label className="jg-field">
              <span>Correo electrónico</span>
              <input className="jg-input" type="email" value={usuario?.email || ""} disabled />
            </label>

            <label className="jg-field">
              <span>Teléfono</span>
              <input
                className="jg-input"
                type="tel"
                value={formBienvenida.telefono}
                onChange={(e) => setFormBienvenida((f) => ({ ...f, telefono: e.target.value }))}
                placeholder="Ej: +56 9 1234 5678"
              />
            </label>

            <label className="jg-field">
              <span>Fecha de cumpleaños</span>
              <input
                className="jg-input"
                type="date"
                value={formBienvenida.fecha_nacimiento}
                onChange={(e) =>
                  setFormBienvenida((f) => ({ ...f, fecha_nacimiento: e.target.value }))
                }
              />
            </label>

            <label className="jg-field">
              <span>Edad</span>
              <input
                className="jg-input"
                type="text"
                value={edadFormulario != null ? `${edadFormulario} años` : "Completa tu cumpleaños"}
                disabled
              />
            </label>
          </div>

          <div className="jg-row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <p className="jg-muted" style={{ fontSize: "0.78rem", margin: 0 }}>
              {bienvenidaCompleta
                ? "Tus datos de bienvenida están completos. Puedes actualizarlos cuando lo necesites."
                : "Completa tu nombre y fecha de cumpleaños para recibir la recompensa de bienvenida una sola vez."}
            </p>
            <button type="submit" className="jg-btn" disabled={guardandoBienvenida}>
              {guardandoBienvenida ? "Guardando..." : bienvenidaCompleta ? "Actualizar información" : "Guardar y reclamar recompensa"}
            </button>
          </div>
        </form>
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <h2>Resumen de tu personaje</h2>
          <span className="jg-panel__sub">Datos reales de tu progreso y actividad</span>
        </div>
        <div className="jg-grid jg-grid--stats">
          <StatCard icono="objetivo" etiqueta="Misiones completadas" valor={misionesCompletadas} nota="Eventos de misión registrados" />
          <StatCard icono="libro" etiqueta="Capacitaciones" valor={cursosCompletados ?? "—"} nota="Cursos completados" />
          <StatCard icono="reloj" etiqueta="Antigüedad" valor={usuario?.date_joined ? formatearFecha(usuario.date_joined) : "—"} nota="Ingreso al sistema" />
          <StatCard icono="caja" etiqueta="Cargo" valor={cargo} nota={perfil.cargo_codigo || "Cargo operativo"} />
        </div>
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Tu aventura</h2>
            <span className="jg-panel__sub">Avanza de rango, completa misiones y desbloquea recompensas</span>
          </div>
          <span className="jg-chip jg-chip--xp"><Icon name="xp" size={14} /> Nivel {nivelActual}</span>
        </div>

        <div className="jg-grid jg-grid--stats" style={{ marginBottom: 20 }}>
          <StatCard icono="trofeo" etiqueta="Progreso de rango" valor={`${progreso.progreso ?? 0}%`} nota={rangoSiguiente ? `Hacia ${rangoSiguiente.nombre}` : "Rango máximo"} color="rgba(255,149,0,.18)" fondo="rgba(255,149,0,.10)" textoColor="#FF9500" />
          <StatCard icono="objetivo" etiqueta="Misiones" valor={`${misionesCompletadasTotal}/${misiones.length || 0}`} nota={`${progresoMisiones}% completadas`} color="rgba(139,92,246,.18)" fondo="rgba(139,92,246,.10)" textoColor="#C4B5FD" />
          <StatCard icono="medalla" etiqueta="Insignias" valor={`${conseguidas.length}/${insignias.length || 0}`} nota={`${insigniasBloqueadas} por desbloquear`} color="rgba(255,193,7,.18)" fondo="rgba(255,193,7,.10)" textoColor="#FFC107" />
          <StatCard icono="chispa" etiqueta="Próximo objetivo" valor={siguienteMision ? `${siguienteMision.actual}/${siguienteMision.objetivo}` : "—"} nota={siguienteMision ? siguienteMision.titulo : "Sin misiones pendientes"} color="rgba(56,189,248,.18)" fondo="rgba(56,189,248,.10)" textoColor="#38BDF8" />
        </div>

        <div className="jg-ruta-rangos" aria-label="Camino de rangos">
          {RANGOS.map((item) => {
            const alcanzado = nivelActual >= item.nivel;
            const actual = nivelActual === item.nivel;
            const siguiente = siguienteNivel === item.nivel;
            return (
              <div
                key={item.nivel}
                className={[
                  "jg-ruta-rangos__item",
                  alcanzado ? "alcanzado" : "",
                  actual ? "actual" : "",
                  siguiente ? "siguiente" : "",
                ].filter(Boolean).join(" ")}
                style={{ "--rango-color": item.color }}
                title={`${item.nombre} · Nivel ${item.nivel}`}
              >
                <span className="jg-ruta-rangos__nivel">{item.nivel}</span>
                <span className="jg-ruta-rangos__nombre">{item.nombre}</span>
                <span className="jg-ruta-rangos__estado">
                  {actual ? "Actual" : alcanzado ? "Desbloqueado" : "Bloqueado"}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Misiones para ganar recompensas</h2>
            <span className="jg-panel__sub">Completa misiones reales para ganar XP y PJG</span>
          </div>
          <span className="jg-chip">{misionesPendientes.length} pendientes</span>
        </div>
        {misiones.length ? (
          <div className="jg-grid jg-grid--cards">
            {misiones.slice(0, 4).map((mision) => (
              <MissionCard
                key={mision.id}
                mision={mision}
                progreso={{
                  actual: mision.actual,
                  objetivo: mision.objetivo,
                  completo: mision.completada,
                }}
              />
            ))}
          </div>
        ) : (
          <EmptyState icono="objetivo" titulo="No hay misiones activas" mensaje="Cuando haya misiones disponibles, aparecerán aquí con sus recompensas." />
        )}
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <h2>Datos de la cuenta</h2>
          <span className="jg-panel__sub">Información registrada por el sistema</span>
        </div>
        <dl className="jg-datos">
          <div><dt>Correo electrónico</dt><dd>{usuario?.email || "—"}</dd></div>
          <div><dt>Teléfono</dt><dd>{usuario?.telefono || "No registrado"}</dd></div>
          <div><dt>Área</dt><dd>{perfil.departamento || "Bodega"}</dd></div>
          <div><dt>Ingreso</dt><dd>{formatearFecha(usuario?.date_joined)}</dd></div>
          <div><dt>Estado</dt><dd>{usuario?.is_active === false ? "Inactiva" : "Activa"}</dd></div>
          <div><dt>Última actualización</dt><dd>{formatearFechaHora(perfil.fecha_actualizacion)}</dd></div>
        </dl>
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Colección de insignias</h2>
            <span className="jg-panel__sub">Logros obtenidos y pendientes del catálogo real</span>
          </div>
          <span className="jg-chip jg-chip--oro">{conseguidas.length} obtenidas</span>
        </div>
        {insignias.length ? (
          <div className="jg-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
            {insignias.map((insignia) => {
              const concedida = conseguidasMap.get(Number(insignia.id));
              return (
                <AchievementBadge
                  key={insignia.id}
                  insignia={insignia}
                  consegida={Boolean(concedida)}
                  fechaConcesion={concedida?.fecha_concesion}
                />
              );
            })}
          </div>
        ) : (
          <EmptyState icono="medalla" titulo="Catálogo de logros vacío" mensaje="No hay insignias configuradas en el sistema." />
        )}
      </section>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <h2>Actividad reciente</h2>
            <span className="jg-panel__sub">Tus últimos eventos registrados</span>
          </div>
          {actividadReciente.length ? (
            <ul className="jg-lista jg-personaje-actividad">
              {actividadReciente.map((evento) => (
                <li key={evento.id}>
                  <span className="jg-row" style={{ gap: 10, minWidth: 0 }}>
                    <span className="jg-personaje-actividad__icono">
                      <Icon name={iconoEvento(evento.tipo)} size={16} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <strong style={{ display: "block" }}>{etiquetaEvento(evento)}</strong>
                      <small>{formatearFechaHora(evento.fecha)}</small>
                    </span>
                  </span>
                  {Number(evento.puntos) > 0 && <span className="jg-chip jg-chip--xp">+{evento.puntos} XP</span>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="historial" titulo="Sin actividad reciente" mensaje="Cuando registres operaciones o completes misiones, verás aquí tu historial." />
          )}
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <h2>Historial de cargos</h2>
            <span className="jg-panel__sub">Ascensos reales autorizados</span>
          </div>
          {cargandoExtra ? (
            <LoadingSkeleton lineas={2} />
          ) : extra.cargos.length ? (
            <ul className="jg-historial">
              {extra.cargos.map((item) => (
                <li key={item.id}>
                  <span className="jg-historial__punto" aria-hidden="true" />
                  <div>
                    <div className="jg-historial__cargo">
                      <span className="jg-muted">{etiquetaCargo(item.cargo_anterior)}</span>
                      <Icon name="flecha" size={14} />
                      <strong>{etiquetaCargo(item.cargo_nuevo)}</strong>
                    </div>
                    <small className="jg-muted">{formatearFecha(item.fecha)}</small>
                    <p className="jg-historial__motivo">{item.motivo || "Sin motivo registrado."}</p>
                    <small className="jg-muted">Autorizado por: {item.administrador_email || "Sistema"}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="trofeo" titulo="Sin cambios de cargo registrados" mensaje="Los ascensos se registran aquí cuando administración los autoriza." />
          )}
        </section>
      </div>

      <div className="jg-dos-columnas">
        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <h2>Objetivos de desarrollo</h2>
            <span className={`jg-chip ${eleg?.elegible ? "jg-chip--exito" : "jg-chip--peligro"}`}>
              <Icon name={eleg?.elegible ? "check" : "alerta"} size={14} />
              {eleg ? (eleg.elegible ? "Elegible" : "En progreso") : "Sin datos"}
            </span>
          </div>
          {cargandoExtra && !eleg ? (
            <LoadingSkeleton lineas={2} />
          ) : eleg?.umbrales ? (
            <>
              <div className="jg-indicadores">
                {INDICADORES.map((config) => (
                  <Indicador
                    key={config.clave}
                    config={config}
                    valor={eleg[config.clave]}
                    umbral={eleg.umbrales[config.clave]}
                  />
                ))}
              </div>
              <p className="jg-muted" style={{ fontSize: "0.78rem", marginTop: 12 }}>
                {faltantes.length
                  ? `Pendiente: ${faltantes.join(", ")}.`
                  : "Todos los umbrales configurados están alcanzados."}{" "}
                Registros: {eleg.movimientos_registrados || 0} · Validados: {eleg.movimientos_validados || 0}.
              </p>
            </>
          ) : (
            <EmptyState icono="objetivo" titulo="Sin indicadores disponibles" mensaje="La elegibilidad no está disponible para este perfil." />
          )}
          <p className="jg-nota-legal" style={{ marginTop: 12 }}>
            Estos indicadores son informativos y no modifican roles, permisos ni salarios.
          </p>
        </section>

        <section className="jg-card jg-panel">
          <div className="jg-panel__head">
            <h2>Certificaciones y recompensas</h2>
            <span className="jg-panel__sub">Emitidas por el sistema de capacitaciones</span>
          </div>
          {cargandoExtra ? (
            <LoadingSkeleton lineas={2} />
          ) : extra.certificados.length ? (
            <ul className="jg-lista">
              {extra.certificados.map((cert) => (
                <li key={cert.id}>
                  <span className="jg-row">
                    <Icon name="libro" size={16} /> <strong>Certificado {cert.codigo || `#${cert.id}`}</strong>
                  </span>
                  <small>{formatearFecha(cert.fecha_emision || cert.fecha)} · Nota {cert.nota ?? "—"}</small>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icono="libro" titulo="Sin certificaciones todavía" mensaje="Completa cursos y aprueba evaluaciones para obtener certificados verificados." />
          )}
        </section>
      </div>
        </div>
      )}
    </>
  );
}