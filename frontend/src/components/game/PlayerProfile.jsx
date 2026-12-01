import Icon from "./Icon";
import { LevelBadge, PJGWallet, RankFrame, XPProgressBar } from "./Basicos";
import { API_ORIGIN } from "../../api";
import { esAdmin, iniciales, rangoVisual } from "../../game/config";

export default function PlayerProfile({ perfil, usuario, compacta = false }) {
  const nombre = perfil?.usuario_nombre || usuario?.nombre || perfil?.nombre || "Trabajador";
  const roles = usuario?.roles || [];
  const cargo = esAdmin(usuario)
    ? "Encargado del programa"
    : perfil?.cargo_efectivo || "Cargo no registrado";
  const rango = rangoVisual(perfil?.nivel, perfil?.rango);
  const antiguedad = usuario?.date_joined
    ? new Date(usuario.date_joined).toLocaleDateString("es-CL", { month: "long", year: "numeric" })
    : null;
  const fotoRaw = usuario?.foto || perfil?.foto || "";
  const foto = fotoRaw ? (fotoRaw.startsWith("http") ? fotoRaw : `${API_ORIGIN}${fotoRaw.startsWith("/") ? "" : "/"}${fotoRaw}`) : "";

  return (
    <section className="jg-bienvenida" aria-label="Perfil del trabajador">
      <RankFrame rango={{ nivel: perfil?.nivel || 1, nombre: rango.nombre }}>
        <div className="jg-avatar">
          {foto ? <img src={foto} alt={`Foto de ${nombre}`} /> : iniciales(nombre)}
        </div>
      </RankFrame>

      <div className="jg-bienvenida__info">
        <p className="jg-section-title" style={{ marginBottom: 8 }}>Centro de operaciones</p>
        <h2>Bienvenido de vuelta, {nombre.split(" ")[0]}</h2>
        <p>
          {cargo} · {perfil?.departamento || "JORGEGAS"}
          {antiguedad && ` · Desde ${antiguedad}`}
        </p>
        <div className="jg-bienvenida__etiquetas">
          <LevelBadge nivel={perfil?.nivel || 1} rango={perfil?.rango} />
          {roles.map((rol) => (
            <span key={rol} className="jg-chip">{rol}</span>
          ))}
          {esAdmin(usuario) && <span className="jg-chip jg-chip--oro">Acceso administrativo</span>}
        </div>
      </div>

      {!compacta && (
        <>
          <div className="jg-bienvenida__progreso">
            <header>
              <span className="jg-muted">Progreso de rango</span>
              <strong>{rango.nombre}</strong>
            </header>
            <XPProgressBar progreso={perfil?.progreso_nivel || {}} compacta />
            <div className="jg-row" style={{ marginTop: 10 }}>
              <span className="jg-chip jg-chip--xp"><Icon name="xp" size={13} /> {perfil?.xp || 0} XP</span>
              <span className="jg-chip"><Icon name="estrella" size={13} /> Nivel {perfil?.nivel || 1}</span>
            </div>
          </div>
          <div className="jg-bienvenida__wallet">
            <PJGWallet saldo={perfil?.monedas_gas_coin || 0} />
            <small className="jg-muted" style={{ fontSize: "0.7rem", textAlign: "center" }}>
              Las recompensas se acreditan desde el sistema central.
            </small>
          </div>
        </>
      )}
    </section>
  );
}
