import { Icon } from "./ui";

export default function MisionesPanel({ misiones, rol }) {
  const sugeridas = sugerenciasPorRol(rol);

  return (
    <div className="jg-anim-entrar">
      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2 className="jg-section-title">Misiones y objetivos</h2>
            <p className="jg-panel__sub">
              Las misiones activas provienen del backend. Las sugerencias operativas solo muestran acciones reales de tu rol.
            </p>
          </div>
        </div>

        {misiones?.length ? (
          <div className="jg-grid jg-grid--cards">
            {misiones.map((m) => (
              <article key={m.id} className="jg-mision">
                <div className="jg-mision__icono"><Icon name="trophy" /></div>
                <div className="jg-mision__body">
                  <div className="jg-mision__titulo">
                    <h3>{m.titulo}</h3>
                    <span className="jg-chip">{m.frecuencia}</span>
                  </div>
                  <p>{m.descripcion}</p>
                  <div className="jg-mision__meta">
                    <span className="jg-chip jg-chip--xp">+{m.recompensa_xp} XP</span>
                    <span className="jg-chip jg-chip--oro">+{m.recompensa_monedas} PJG</span>
                    <span className="jg-chip">Métrica: {m.metrica}</span>
                    <span className="jg-chip">Objetivo: {m.objetivo}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="jg-vacio">
            <strong>No hay misiones configuradas</strong>
            <p>El administrador puede crear misiones activas desde la configuración de gamificación.</p>
          </div>
        )}
      </section>

      <section className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2 className="jg-section-title">Acciones sugeridas para tu rol</h2>
            <p className="jg-panel__sub">Guía operativa basada en módulos existentes y permisos reales.</p>
          </div>
        </div>
        <div className="jg-grid jg-grid--cards">
          {sugeridas.map((item) => (
            <article key={item.title} className="jg-mision">
              <div className="jg-mision__icono"><Icon name={item.icon} /></div>
              <div className="jg-mision__body">
                <div className="jg-mision__titulo"><h3>{item.title}</h3><span className="jg-chip">{item.tag}</span></div>
                <p>{item.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function sugerenciasPorRol(rol) {
  if (rol === "ADMINISTRADOR" || rol === "ADMIN") {
    return [
      { icon: "shield", title: "Revisar alertas", desc: "Supervisa incidencias, ajustes y movimientos pendientes.", tag: "Control" },
      { icon: "check", title: "Validar cierres", desc: "Confirma cierres diarios y revisa diferencias de conteo físico.", tag: "Auditoría" },
      { icon: "chart", title: "Consultar estadísticas", desc: "Evalúa desempeño operativo y tendencias del inventario.", tag: "Gestión" },
    ];
  }
  if (rol === "MECANICO") {
    return [
      { icon: "wrench", title: "Revisar mantenciones", desc: "Comprueba trabajos pendientes y prioridades del taller.", tag: "Taller" },
      { icon: "truck", title: "Actualizar kilometrajes", desc: "Registra kilometraje cuando el módulo esté disponible y autorizado.", tag: "Flota" },
      { icon: "check", title: "Completar trabajos", desc: "Cierra reparaciones realizadas con evidencia operativa.", tag: "Ejecución" },
    ];
  }
  return [
    { icon: "inventory", title: "Revisar inventario", desc: "Verifica existencias de cilindros llenos y vacíos por categoría.", tag: "Bodega" },
    { icon: "box", title: "Registrar movimientos", desc: "Registra compras, ventas, mermas y recuperaciones del día.", tag: "Operación" },
    { icon: "check", title: "Completar cierre diario", desc: "Confirma el conteo físico antes del cierre de jornada.", tag: "Cierre" },
  ];
}
