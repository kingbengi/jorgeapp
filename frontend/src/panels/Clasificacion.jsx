import { useEffect, useState } from "react";
import { listarPerfiles } from "../api";
import Icon from "../components/game/Icon";
import { EmptyState, Leaderboard, LoadingSkeleton } from "../components/game/Basicos";
import { esAdmin } from "../game/config";

export default function Clasificacion({ usuario, datos }) {
  const [perfiles, setPerfiles] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const puedeVer = esAdmin(usuario);

  useEffect(() => {
    if (!puedeVer) return;
    let activo = true;
    setCargando(true);
    listarPerfiles()
      .then((respuesta) => {
        if (!activo) return;
        setPerfiles(respuesta?.results ?? respuesta ?? []);
      })
      .catch((err) => { if (activo) setError(err.message); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [puedeVer]);

  if (!puedeVer) {
    return (
      <EmptyState
        icono="trofeo"
        titulo="Clasificación pendiente"
        mensaje="No existe un servicio de clasificación individual o por equipos expuesto a los trabajadores. Cuando se habilite, priorizará calidad, seguridad, colaboración y aprendizaje; nunca sanciones automáticas ni datos laborales sensibles."
      />
    );
  }

  if (cargando) return <LoadingSkeleton lineas={4} />;
  if (error) return <EmptyState icono="alerta" titulo="No se pudo cargar la clasificación" mensaje={error} />;

  const entradas = perfiles
    .map((p) => ({
      id: p.id,
      nombre: p.usuario_nombre || p.nombre || p.usuario_email,
      valor: Number(p.xp || 0),
      unidad: "XP",
    }))
    .sort((a, b) => b.valor - a.valor);

  return (
    <>
      <div className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Clasificación interna</h2>
            <span className="jg-panel__sub">Vista restringida a administración · XP real del sistema</span>
          </div>
          <span className="jg-chip jg-chip--oro"><Icon name="escudo" size={13} /> Acceso autorizado</span>
        </div>
      </div>
      <section className="jg-card jg-panel">
        <Leaderboard entradas={entradas} />
      </section>
      <div className="jg-card jg-panel">
        <p className="jg-section-title">Torneos y temporadas</p>
        <EmptyState
          icono="relampago"
          titulo="Torneos PJG pendientes"
          mensaje="El sistema no registra temporadas, desafíos colectivos ni historial de campeones. No se muestran cuenta regresivas ni premios ficticios."
        />
      </div>
    </>
  );
}
