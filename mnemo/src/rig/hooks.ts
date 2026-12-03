import { animate, useMotionValue, useSpring, type MotionValue } from 'motion/react';
import { useEffect, type RefObject } from 'react';
import { LOOK_SPRING } from './presets';

/**
 * Normalised gaze (-1..1 on each axis) toward the pointer, or toward the focused
 * element while the user is typing. Motion values only: no React re-render per move.
 */
export function useLookAt(ref: RefObject<HTMLElement | null>, enabled: boolean): { x: MotionValue<number>; y: MotionValue<number> } {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, LOOK_SPRING);
  const y = useSpring(rawY, LOOK_SPRING);

  useEffect(() => {
    if (!enabled) {
      rawX.set(0);
      rawY.set(0);
      return;
    }
    let frame = 0;
    const aim = (px: number, py: number) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.42;
      const dx = px - cx;
      const dy = py - cy;
      const reach = Math.max(window.innerWidth, window.innerHeight) * 0.45;
      rawX.set(Math.max(-1, Math.min(1, dx / reach)));
      rawY.set(Math.max(-1, Math.min(1, dy / reach)));
    };
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => aim(e.clientX, e.clientY));
    };
    const onFocus = () => {
      const a = document.activeElement;
      if (!(a instanceof HTMLElement) || a === document.body || ref.current?.contains(a)) return;
      const r = a.getBoundingClientRect();
      aim(r.left + r.width / 2, r.top + r.height / 2);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('focusin', onFocus);
    window.addEventListener('keydown', onFocus, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('focusin', onFocus);
      window.removeEventListener('keydown', onFocus);
    };
  }, [enabled, ref, rawX, rawY]);

  return { x, y };
}

/** Random blink every 3–6 s (120 ms), with an occasional double blink. Returns eyelid scaleY. */
export function useBlink(enabled: boolean): MotionValue<number> {
  const lid = useMotionValue(0);
  useEffect(() => {
    if (!enabled) {
      lid.set(0);
      return;
    }
    // every await is followed by a cancellation check: a pose change or unmount mid-blink
    // must not reschedule a loop nobody can clear
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pause: ReturnType<typeof setTimeout> | undefined;
    let anim: ReturnType<typeof animate> | undefined;
    const shut = async () => {
      anim = animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
      await anim;
    };
    const blink = async () => {
      await shut();
      if (cancelled) return;
      if (Math.random() < 0.2) {
        await new Promise<void>((r) => { pause = setTimeout(r, 140); });
        if (cancelled) return;
        await shut();
        if (cancelled) return;
      }
      schedule();
    };
    const schedule = () => {
      if (!cancelled) timer = setTimeout(blink, 3000 + Math.random() * 3000);
    };
    schedule();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(pause);
      anim?.stop();
      lid.set(0);
    };
  }, [enabled, lid]);
  return lid;
}
