/** Motion presets: elegant, slow, never bouncy. All transform/opacity only (GPU friendly). */
import type { Transition } from 'motion/react';

export const FLOAT_S = 3.8;
export const FLOAT_SLEEP_S = 7;
export const FLOAT_PX = 8;

export const loop = (duration: number, delay = 0): Transition => ({
  duration,
  delay,
  repeat: Infinity,
  ease: 'easeInOut',
});

export const float = (sleeping: boolean) => ({
  animate: { y: [0, -FLOAT_PX, 0] },
  transition: loop(sleeping ? FLOAT_SLEEP_S : FLOAT_S),
});

export const breathe = { animate: { scale: [1, 1.015, 1] }, transition: loop(FLOAT_S) };
/** hands float with a phase offset from the body */
export const handFloat = (side: 'left' | 'right') => ({
  animate: { y: [0, -5, 0], rotate: side === 'left' ? [-3, 3, -3] : [3, -3, 3] },
  transition: loop(FLOAT_S, side === 'left' ? 0.7 : 1.1),
});
export const featherSway = { animate: { rotate: [-3.5, 3, -3.5] }, transition: loop(5.6) };
export const hemSway = { animate: { skewX: [-1.2, 1.2, -1.2], opacity: [0.75, 1, 0.75] }, transition: loop(4.6, 0.4) };
export const corePulse = { animate: { scale: [1, 1.1, 1], opacity: [0.85, 1, 0.85] }, transition: loop(2.6) };
export const filamentTwinkle = { animate: { opacity: [0.6, 1, 0.6], scale: [0.9, 1.15, 0.9] }, transition: loop(2.1, 0.3) };
export const talkNod = { animate: { rotate: [0, 1.6, -0.8, 0] }, transition: { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } as Transition };

/** state crossfade */
export const fade: Transition = { duration: 0.26, ease: 'easeOut' };
export const enter = { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, y: 12 } };

/** two soft hops for "happy" */
export const hops: { y: number[]; transition: Transition } = {
  y: [0, -14, 0, -8, 0],
  transition: { duration: 0.95, ease: 'easeOut', times: [0, 0.28, 0.55, 0.78, 1] },
};

export const LOOK_SPRING = { stiffness: 90, damping: 18, mass: 0.6 };
export const RING_SPRING = { stiffness: 60, damping: 16 };
export const MAX_TILT_DEG = 12;
