import { useState } from "react";
import { AchievementBadge, EmptyState, LoadingSkeleton } from "../components/game/Basicos";
import { RAREZAS, rarezaDeInsignia } from "../game/config";

const FILTROS = [
  { id: "", etiqueta: "Todas" },
  { id: "obtenidas", etiqueta: "Obtenidas" },
  { id: "bloqueadas", etiqueta: "Bloqueadas" },
];

function progresoInsignia(insignia, perfil, eventos) {
  const criterio = insignia?.criterio || {};
  const objetivo = Number(criterio.valor ?? 0);
  if (!objetivo) return null;
  let actual = 0;
  const tipo = String(criterio.tipo || "");
  if (tipo.includes("movimiento")) {
    actual = eventos.filter((e) => e.tipo === "MOVIMIENTO_REGISTRADO").length;
  } else if (tipo.includes("curso") || tipo.includes("capacitacion")) {
    actual = eventos.filter((e) => e.origen_tipo === "CAPACITACION").length;
  } else if (tipo.includes("xp")) {
    actual = Number(perfil?.xp || 0);
  } else if (tipo.includes("nivel")) {
    actual = Number(perfil?.nivel || 0);
  } else {
    return null;
  }
  return { actual: Math.min(actual, objetivo), objetivo };
}

export default function Logros({ datos, cargando, error }) {
  const [filtro, setFiltro] = useState("");
  if (cargando) return <LoadingSkeleton lineas={4} />;
  if (error) return <EmptyState icono="alerta" titulo="No se pudieron cargar los logros" mensaje={error} />;

  const insignias = datos.insignias || [];
  const conseguidas = new Map((datos.insigniasConseguidas || []).map((c) => [Number(c.insignia?.id), c]));
  const filtradas = insignias.filter((insignia) => {
    if (filtro === "obtenidas") return conseguidas.has(Number(insignia.id));
    if (filtro === "bloqueadas") return !conseguidas.has(Number(insignia.id));
    return true;
  });

  return (
    <>
      <div className="jg-card jg-panel">
        <div className="jg-panel__head">
          <div>
            <h2>Colección de logros</h2>
            <span className="jg-panel__sub">{conseguidas.size} de {insignias.length} desbloqueados</span>
          </div>
          <span className="jg-chip jg-chip--oro">{Math.round((conseguidas.size / Math.max(insignias.length, 1)) * 100)}%</span>
        </div>
        <div className="jg-row">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              className={`jg-chip${filtro === f.id ? " jg-chip--oro" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => setFiltro(f.id)}
            >
              {f.etiqueta}
            </button>
          ))}
        </div>
        <div className="jg-row" style={{ marginTop: 12 }}>
          {Object.entries(RAREZAS).map(([clave, rareza]) => (
            <span key={clave} className="jg-chip" style={{ color: rareza.color, borderColor: `${rareza.color}55` }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: rareza.color }} /> {rareza.etiqueta}
            </span>
          ))}
        </div>
      </div>

      {filtradas.length ? (
        <div className="jg-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))" }}>
          {filtradas.map((insignia) => {
            const concedida = conseguidas.get(Number(insignia.id));
            const avance = progresoInsignia(insignia, datos.perfil, datos.eventos);
            return (
              <div key={insignia.id}>
                <AchievementBadge
                  insignia={insignia}
                  consegida={Boolean(concedida)}
                  fechaConcesion={concedida?.fecha_concesion}
                />
                {!concedida && avance && (
                  <div style={{ padding: "0 8px" }}>
                    <div className="jg-barra" style={{ height: 6 }}>
                      <span style={{ width: `${Math.round((avance.actual / avance.objetivo) * 100)}%`, background: RAREZAS[rarezaDeInsignia(insignia)].color }} />
                    </div>
                    <small className="jg-muted" style={{ fontSize: "0.68rem" }}>{avance.actual} / {avance.objetivo}</small>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icono="medalla" titulo="Sin logros en este filtro" mensaje="Prueba con otro filtro o consulta el catálogo completo." />
      )}
    </>
  );
}
