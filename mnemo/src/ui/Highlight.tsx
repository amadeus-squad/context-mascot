import { useEffect, useState } from 'react';

/**
 * Soft cyan ring around a host element. Purely visual: fixed position,
 * pointer-events none, never moves or restyles the host element.
 */
export function Highlight({ selector, still }: { selector: string | null; still: boolean }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!selector) {
      setRect(null);
      return;
    }
    let raf = 0;
    const measure = () => {
      const el = document.querySelector(selector);
      const r = el?.getBoundingClientRect() ?? null;
      setRect((prev) =>
        prev && r && prev.x === r.x && prev.y === r.y && prev.width === r.width && prev.height === r.height ? prev : r);
    };
    const loop = () => {
      measure();
      raf = requestAnimationFrame(loop);
    };
    // follow scroll/resize/layout cheaply: one getBoundingClientRect per frame while visible
    loop();
    return () => cancelAnimationFrame(raf);
  }, [selector]);
  if (!rect || rect.width === 0) return null;
  const pad = 6;
  return (
    <div className={`mnemo-highlight${still ? ' mnemo-highlight--still' : ''}`} aria-hidden="true"
      style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
  );
}

/** Horizontal direction (-1..1) from Mnémo's box toward the target, for the lean. */
export function leanToward(selector: string | null, from: HTMLElement | null): number {
  if (!selector || !from) return 0;
  const el = document.querySelector(selector);
  if (!el) return 0;
  const a = from.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  return Math.max(-1, Math.min(1, dx / 300));
}
