import { AnimatePresence, m as motion } from 'motion/react';
import { NAME } from '../content';
import type { Bubble as BubbleData } from '../machine';

export interface BubbleProps {
  bubble: BubbleData | null;
  thinking: boolean;
  still: boolean;
  canRun: boolean;
  onOk: () => void;
  onLater: () => void;
  onMute: () => void;
  onAction: () => void;
  onHold: (hold: boolean) => void;
}

/** Speech bubble. Never takes focus; its controls are reachable with Tab. */
export function Bubble({ bubble, thinking, still, canRun, onOk, onLater, onMute, onAction, onHold }: BubbleProps) {
  const t = still ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' as const };
  return (
    <AnimatePresence>
      {(bubble || thinking) && (
        <motion.div key={bubble ? `b-${bubble.shownAt}` : 'thinking'} className="mnemo-bubble" lang="fr"
          initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6 }} transition={t}
          onPointerEnter={() => onHold(true)} onPointerLeave={() => onHold(false)}
          onFocus={() => onHold(true)} onBlur={() => onHold(false)}>
          {thinking && !bubble ? (
            <p className="mnemo-bubble__text mnemo-dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></p>
          ) : bubble ? (
            <>
              <p className="mnemo-bubble__text">{bubble.text}</p>
              <div className="mnemo-bubble__controls">
                {bubble.line.action && canRun && (
                  <button type="button" className="mnemo-btn mnemo-btn--primary" onClick={onAction}>
                    {bubble.line.action.label}
                  </button>
                )}
                <button type="button" className="mnemo-btn" onClick={onOk}>OK</button>
                {bubble.spontaneous && (
                  <button type="button" className="mnemo-btn" onClick={onLater}>Plus tard</button>
                )}
                <button type="button" className="mnemo-btn mnemo-btn--icon" onClick={onMute}
                  aria-label={`Rendre ${NAME} muette`} title={`Rendre ${NAME} muette (touche M)`}>
                  <span aria-hidden="true">🔕</span>
                </button>
              </div>
            </>
          ) : null}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
