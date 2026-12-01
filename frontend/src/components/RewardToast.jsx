import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import GameIcon from "./game/Lucide";

export default function RewardToast({ reward, onClose }) {
  const reduce = useReducedMotion();
  // `onClose` suele ser una flecha inline que cambia en cada render; usarla
  // como dependencia reiniciaba el temporizador indefinidamente.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!reward) return undefined;
    const timer = setTimeout(() => onCloseRef.current(), 3600);
    return () => clearTimeout(timer);
  }, [reward]);

  if (!reward) return null;

  const icono = reward.icono || reward.icon || "chispa";
  const titulo = reward.titulo || reward.title || "Recompensa obtenida";
  const detalle = reward.detalle || reward.message || "Tu actividad ha sido reconocida.";

  return (
    <div className="jg-recompensa-backdrop" role="status" aria-live="polite">
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24 }}
        className="jg-recompensa"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="jg-recompensa__icono"><GameIcon name={icono} size={42} /></div>
        <p className="jg-section-title" style={{ justifyContent: "center" }}>
          {reward.etiqueta || "¡Logro desbloqueado!"}
        </p>
        <h2>{titulo}</h2>
        <p>{detalle}</p>
        <div className="jg-row" style={{ justifyContent: "center", marginTop: 16 }}>
          {reward.xp ? <span className="jg-chip jg-chip--xp">+{reward.xp} XP</span> : null}
          {reward.pjg ? <span className="jg-chip jg-chip--oro">+{reward.pjg} PJG</span> : null}
        </div>
        <button type="button" className="jg-btn" style={{ marginTop: 24 }} onClick={onClose}>
          Continuar
        </button>
      </motion.div>
    </div>
  );
}
