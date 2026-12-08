import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./game/Lucide";
import {
  GRUPOS,
  esAdmin,
  esGustavo,
  esLoreto,
  iniciales,
  modulosPara,
  rangoVisual,
} from "../game/config";

const CARGOS = {
  BODEGUERO: "Bodeguero",
  SUBENCARGADO_BODEGA: "Subencargado de Bodega",
  ENCARGADO_BODEGA: "Encargado de Bodega",
  ENCARGADO_PROGRAMA: "Encargado del programa",
  MECANICO: "Mecánico",
};

const MOVIL = ["dashboard", "inventario", "conteo", "capacitaciones", "perfil"];
const MOVIL_SIMPLE = ["dashboard", "inventario", "conteo", "flota", "perfil"];
const MODULOS_SIMPLES = ["dashboard", "inventario", "conteo", "movimientos", "flota", "perfil"];

const superficie = "bg-[var(--tarjeta)] border-[var(--borde)]";

function leerTema() {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export default function AppShell({
  children,
  usuario,
  perfil,
  pestana,
  onNavegar,
  onLogout,
  notificaciones = [],
}) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [notifAbierto, setNotifAbierto] = useState(false);
  const [tema, setTema] = useState(leerTema);
  const reduce = useReducedMotion();

  const nombre = usuario?.nombre || perfil?.usuario_nombre || "Usuario";
  const roles = usuario?.roles || [];
  const esAdminUser = esAdmin(usuario);
  const vistaSimple = esGustavo(usuario);
  const esLoretoUser = esLoreto(usuario);
  const cargo = esAdminUser
    ? "Encargado del programa"
    : CARGOS[String(perfil?.cargo_efectivo || perfil?.cargo_codigo || "").toUpperCase()] || "Operario";
  const modulos = vistaSimple
    ? modulosPara(usuario).filter((m) => MODULOS_SIMPLES.includes(m.id))
    : modulosPara(usuario);
  const moduloActual = modulos.find((m) => m.id === pestana) || modulos[0];
  const inicialesTexto = iniciales(nombre) || "JG";
  const nivel = perfil?.nivel || 1;
  const rango = rangoVisual(nivel, perfil?.rango);
  const foto =
    perfil?.foto || perfil?.foto_url || perfil?.avatar_url || usuario?.foto || usuario?.foto_url || "";

  const cambiarTema = () => {
    const siguiente = tema === "light" ? "dark" : "light";
    setTema(siguiente);
    document.documentElement.dataset.theme = siguiente;
    try { localStorage.setItem("jorgegas_tema", siguiente); } catch { /* sin almacenamiento */ }
  };

  const navegar = (id) => {
    onNavegar(id);
    setMenuAbierto(false);
    setNotifAbierto(false);
  };

  const transicion = reduce ? { duration: 0 } : { duration: 0.18 };

  return (
    <div className="min-h-screen bg-[var(--fondo)] text-[var(--texto)]">
      {menuAbierto && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          aria-label="Cerrar menú"
          onClick={() => setMenuAbierto(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r ${superficie} transition-transform duration-200 lg:translate-x-0 ${
          menuAbierto ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Navegación principal"
      >
        <div className="border-b border-[var(--borde)] px-4 py-4">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={() => navegar("perfil")}
              aria-label={`Abrir perfil de ${nombre}`}
              title="Ver mi perfil"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-2.5 text-left transition-colors hover:border-[var(--borde-fuerte)]"
            >
              <span className="relative shrink-0">
                <span
                  className="grid h-12 w-12 place-items-center overflow-hidden rounded-2xl text-sm font-semibold text-[var(--naranja-brillo)]"
                  style={{ background: "var(--tarjeta)" }}
                >
                  {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : inicialesTexto}
                </span>
                {!vistaSimple && (
                  <span className="absolute -bottom-1 -right-1 rounded-lg border border-[var(--borde)] bg-[var(--tarjeta)] px-1.5 py-0.5 text-[10px] font-black text-[var(--naranja-brillo)]">
                    Nv {nivel}
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm leading-tight">{nombre}</strong>
                <small className="block truncate text-[11px] font-medium text-[var(--texto-suave)]">
                  {vistaSimple ? cargo : rango.nombre}
                </small>
                {!vistaSimple && (
                  <>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--fondo-2)]">
                      <span
                        className="block h-full rounded-full bg-[var(--degradado-naranja)] transition-[width] duration-700"
                        style={{ width: `${Math.min(100, Number(perfil?.progreso_nivel?.progreso) || 0)}%` }}
                      />
                    </span>
                    <small className="mt-1 block text-[10px] text-[var(--texto-suave)]">
                      {perfil?.xp ?? 0} XP · {perfil?.monedas_gas_coin ?? 0} PJG
                    </small>
                  </>
                )}
              </span>
            </button>
            <button
              type="button"
              className="mt-1 rounded-lg p-1.5 text-[var(--texto-suave)] hover:bg-[var(--superficie)] lg:hidden"
              onClick={() => setMenuAbierto(false)}
              aria-label="Cerrar menú"
            >
              <GameIcon name="close" size={18} />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {GRUPOS.filter((grupo) => modulos.some((m) => m.grupo === grupo)).map((grupo) => (
            <div key={grupo} className="mb-5">
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-[var(--texto-suave)]">{grupo}</p>
              <div className="space-y-1">
                {modulos
                  .filter((m) => m.grupo === grupo)
                  .map((modulo) => {
                    const activo = pestana === modulo.id;
                    const pendiente = modulo.estado === "pendiente";
                    return (
                      <button
                        key={modulo.id}
                        type="button"
                        disabled={pendiente}
                        aria-current={activo ? "page" : undefined}
                        onClick={() => navegar(modulo.id)}
                        className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                          activo
                            ? "border border-[var(--borde)] bg-[var(--superficie)] text-[var(--texto)]"
                            : "border border-transparent text-[var(--texto-suave)] hover:bg-[var(--superficie)] hover:text-[var(--texto)]"
                        } ${pendiente ? "cursor-not-allowed opacity-40" : ""}`}
                      >
                        <GameIcon
                          name={modulo.icono}
                          size={18}
                          className={activo ? "text-[var(--naranja-brillo)]" : undefined}
                        />
                        <span className="flex-1">{modulo.etiqueta}</span>
                        {modulo.soloAdmin && <GameIcon name="shield" size={13} className="text-[var(--texto-suave)]" />}
                        {pendiente && <span className="text-[9px] uppercase text-[var(--texto-suave)]">Pronto</span>}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--borde)] p-4">
          <div className="mb-3 flex items-center gap-2 opacity-80">
            <img
              src="/logo-jorgegas-recortado.jpg"
              alt=""
              className="h-7 w-7 rounded-lg bg-white object-contain p-0.5"
            />
            <span>
              <span className="block text-[11px] font-semibold tracking-[0.12em]">JORGEGAS</span>
              <span className="block text-[9px] font-medium uppercase tracking-widest text-[var(--texto-suave)]">
                Centro de operaciones
              </span>
            </span>
          </div>
          {!vistaSimple && (
            <div className="rounded-2xl border border-[var(--borde)] bg-[var(--superficie)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--texto-suave)]">PJG</span>
                <strong className="tabular-nums text-[var(--oro)]">{perfil?.monedas_gas_coin ?? 0}</strong>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-[var(--texto-suave)]">Nivel</span>
                <strong className="tabular-nums">{nivel}</strong>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--fondo-2)]">
                <div
                  className="h-full rounded-full bg-[var(--degradado-naranja)] transition-[width] duration-700"
                  style={{ width: `${Math.min(100, Number(perfil?.progreso_nivel?.progreso) || 0)}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-[var(--texto-suave)]">{rango.nombre}</p>
            </div>
          )}
        </div>
      </aside>

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--borde)] bg-[var(--fondo)]/95 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-2 text-[var(--texto)] lg:hidden"
              onClick={() => setMenuAbierto(true)}
              aria-label="Abrir menú"
            >
              <GameIcon name="menu" size={20} />
            </button>
            <div>
              <strong className="block text-base leading-tight">{moduloActual?.etiqueta || "Centro"}</strong>
              <small className="text-xs text-[var(--texto-suave)]">
                {cargo}{esAdminUser ? " · Acceso administrativo" : roles.length ? ` · ${roles.join(" · ")}` : ""}
              </small>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cambiarTema}
              className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-2.5 text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
              aria-label={tema === "light" ? "Activar modo oscuro" : "Activar modo claro"}
              title={tema === "light" ? "Modo oscuro" : "Modo claro"}
            >
              <GameIcon name={tema === "light" ? "luna" : "sol"} size={18} />
            </button>

            <div className="relative">
              <button
                type="button"
                className="relative rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-2.5 text-[var(--texto-suave)] hover:border-[var(--borde-fuerte)] hover:text-[var(--naranja-brillo)]"
                onClick={() => setNotifAbierto((v) => !v)}
                aria-label="Notificaciones"
                aria-expanded={notifAbierto}
              >
                <GameIcon name="bell" size={19} />
                {notificaciones.length > 0 && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--naranja)]" />
                )}
              </button>
              {notifAbierto && (
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={transicion}
                  className="absolute right-0 mt-2 w-80 rounded-2xl border border-[var(--borde-fuerte)] bg-[var(--tarjeta)] p-4 shadow-[var(--sombra)]"
                >
                  <h3 className="mb-3 text-sm font-bold">Notificaciones</h3>
                  {notificaciones.length ? (
                    <ul className="space-y-3">
                      {notificaciones.map((n, i) => (
                        <li key={i} className="flex gap-3 text-sm">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--degradado-naranja-suave)] text-[var(--naranja-brillo)]">
                            <GameIcon name={n.icon || "bell"} size={16} />
                          </span>
                          <span>
                            <strong className="block leading-tight">{n.title}</strong>
                            <small className="text-[var(--texto-suave)]">{n.message}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[var(--texto-suave)]">No hay notificaciones nuevas.</p>
                  )}
                </motion.div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navegar("perfil")}
              className="hidden items-center gap-2 rounded-xl border border-[var(--borde)] bg-[var(--superficie)] px-2 py-1.5 sm:flex"
            >
              <span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-[var(--superficie)] text-xs font-semibold text-[var(--naranja-brillo)]">
                {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : inicialesTexto}
              </span>
              <span className="text-left">
                <strong className="block text-xs leading-tight">{nombre.split(" ")[0]}</strong>
                <small className="block text-[10px] text-[var(--texto-suave)]">{cargo}</small>
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-2.5 text-[var(--texto-suave)] hover:border-[var(--peligro)] hover:text-[var(--peligro)]"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <GameIcon name="logout" size={19} />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 lg:px-8 lg:pb-10">
          {pestana !== "dashboard" && !vistaSimple && (
            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--borde)] bg-[var(--tarjeta)] px-4 py-3 backdrop-blur-xl">
              <span className="jg-chip jg-chip--xp">Nivel {nivel}</span>
              <span className="jg-chip">{rango.nombre}</span>
              <div className="min-w-[180px] flex-1">
                <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--texto-suave)]">
                  <span>XP</span>
                  <span className="tabular-nums">{perfil?.xp ?? 0}{perfil?.progreso_nivel?.xp_siguiente ? ` / ${perfil.progreso_nivel.xp_siguiente}` : ""}</span>
                </div>
                <div className="jg-barra jg-barra--xp" style={{ height: 8 }}><span style={{ width: `${Math.min(100, Number(perfil?.progreso_nivel?.progreso) || 0)}%` }} /></div>
              </div>
              <span className="jg-chip jg-chip--oro"><GameIcon name="moneda" size={14} /> {perfil?.monedas_gas_coin ?? 0} PJG</span>
            </div>
          )}
          {children}
        </main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--borde)] bg-[var(--tarjeta)]/95 px-1 py-1.5 backdrop-blur lg:hidden"
        aria-label="Navegación móvil"
      >
        {(() => {
          if (esLoretoUser) {
            return ["pedidos", "mapa", "integraciones"].map((id) => {
              const modulo = modulos.find((m) => m.id === id);
              if (!modulo) return null;
              const activo = pestana === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navegar(id)}
                  aria-current={activo ? "page" : undefined}
                  className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-medium transition-colors ${
                    activo ? "bg-[var(--superficie)] text-[var(--naranja-brillo)]" : "text-[var(--texto-suave)]"
                  }`}
                >
                  <GameIcon name={modulo.icono} size={22} />
                  <span className="truncate">{modulo.corta || modulo.etiqueta}</span>
                </button>
              );
            });
          }
          return (vistaSimple ? MOVIL_SIMPLE : MOVIL).map((id) => {
            const modulo = modulos.find((m) => m.id === id);
            if (!modulo) return null;
            const activo = pestana === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navegar(id)}
                aria-current={activo ? "page" : undefined}
                className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-medium transition-colors ${
                  activo ? "bg-[var(--superficie)] text-[var(--naranja-brillo)]" : "text-[var(--texto-suave)]"
                }`}
              >
                <GameIcon name={modulo.icono} size={22} />
                <span className="truncate">{modulo.corta || modulo.etiqueta}</span>
              </button>
            );
          });
        })()}
        {!vistaSimple && !esLoretoUser && (
          <button
            type="button"
            onClick={() => setMenuAbierto(true)}
            aria-label="Ver todas las pestañas"
            className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-bold text-[var(--texto-suave)] transition-colors hover:text-[var(--naranja-brillo)]"
          >
            <GameIcon name="menu" size={22} />
            <span>Más</span>
          </button>
        )}
      </nav>
    </div>
  );
}
