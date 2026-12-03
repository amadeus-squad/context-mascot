/** Vector parts (same paths as art-src/svg, drawn in Inkscape): progress ring, think orbit, mouths. */
import { m as motion, useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';
import { RING_SPRING } from './presets';

/** Ring fill = restored ratio, sprung. Track keeps the segmented look of the drawing. */
export function ProgressRing({ progress, size, still }: { progress: number; size: number; still: boolean }) {
  const p = useSpring(progress, still ? { duration: 0 } : RING_SPRING);
  useEffect(() => p.set(Math.max(0, Math.min(1, progress))), [p, progress]);
  const offset = useTransform(p, (v) => 100 - v * 100);
  const glow = useTransform(p, (v) => 0.35 + v * 0.65);
  return (
    <svg className="mnemo-ring" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <g transform="rotate(-90 32 32)" fill="none" strokeLinecap="round">
        <circle cx="32" cy="32" r="26" stroke="var(--mnemo-cyan)" strokeOpacity="0.2" strokeWidth="3"
          pathLength={100} strokeDasharray="21 4" />
        <motion.circle cx="32" cy="32" r="26" stroke="var(--mnemo-cyan)" strokeWidth="3"
          pathLength={100} strokeDasharray="100 100" style={{ strokeDashoffset: offset, opacity: glow }} />
      </g>
    </svg>
  );
}

/** Slow orbit drawn over the orb while thinking. */
export function ThinkOrbit({ size }: { size: number }) {
  return (
    <motion.svg className="mnemo-orbit" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"
      animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}>
      <circle cx="32" cy="32" r="30" fill="none" stroke="var(--mnemo-cyan)" strokeWidth="1.6"
        strokeDasharray="2 7" strokeLinecap="round" opacity="0.8" />
    </motion.svg>
  );
}

const MOUTHS = [
  <path key="0" d="M13 11 Q20 14 27 11" fill="none" stroke="#3b2a36" strokeWidth="1.8" strokeLinecap="round" />,
  <g key="1">
    <path d="M15 9 Q20 8 25 9 Q24 16 20 16 Q16 16 15 9 Z" fill="#2b1823" stroke="#3b2a36" strokeWidth="1.2" strokeLinejoin="round" />
    <ellipse cx="20" cy="14.2" rx="3" ry="1.6" fill="#e58c9e" />
  </g>,
  <g key="2">
    <path d="M13 8 Q20 6.5 27 8 Q26 20 20 20 Q14 20 13 8 Z" fill="#2b1823" stroke="#3b2a36" strokeWidth="1.3" strokeLinejoin="round" />
    <ellipse cx="20" cy="17" rx="4.6" ry="2.4" fill="#e58c9e" />
  </g>,
  <g key="3">
    <path d="M9 7 Q20 5 31 7 Q29 21 20 21 Q11 21 9 7 Z" fill="#2b1823" stroke="#3b2a36" strokeWidth="1.4" strokeLinejoin="round" />
    <ellipse cx="20" cy="17.6" rx="6" ry="2.8" fill="#e58c9e" />
  </g>,
];

/** Viseme 0 closed · 1 small · 2 open · 3 wide */
export function Mouth({ viseme, width }: { viseme: number; width: number }) {
  return (
    <svg className="mnemo-mouth" width={width} height={(width * 24) / 40} viewBox="0 0 40 24" aria-hidden="true">
      {MOUTHS[Math.max(0, Math.min(3, viseme))]}
    </svg>
  );
}
