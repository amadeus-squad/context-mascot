import { useLayoutEffect, useState, type RefObject } from 'react';

/** `document.querySelector` that treats an invalid selector as "not found" instead of throwing. */
export function querySafe(selector: string | null): Element | null {
  if (!selector || typeof document === 'undefined') return null;
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

/** Horizontal direction (-1..1) from box `a` toward box `b`, for the lean. */
export const leanBetween = (a: DOMRect, b: DOMRect): number =>
  Math.max(-1, Math.min(1, (b.left + b.width / 2 - (a.left + a.width / 2)) / 300));

export interface TargetInfo {
  /** the target's box, or null when it is missing, hidden or the selector is invalid */
  rect: DOMRect | null;
  /** -1..1 toward the target from `from` (0 when there is no target) */
  lean: number;
}

const NONE: TargetInfo = { rect: null, lean: 0 };
const sameRect = (a: DOMRect | null, b: DOMRect | null) =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

/**
 * Tracks a host element by selector, outside render: measured once, then again only when something
 * may have moved it (scroll, resize, its own size, DOM changes), at most once per frame.
 * The target may appear or disappear while the same line is shown.
 */
export function useTarget(selector: string | null, from: RefObject<HTMLElement | null>): TargetInfo {
  const [info, setInfo] = useState<TargetInfo>(NONE);

  useLayoutEffect(() => {
    if (!selector) {
      setInfo(NONE);
      return;
    }
    let raf = 0;
    let observed: Element | null = null;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule());

    const measure = () => {
      raf = 0;
      const el = querySafe(selector);
      if (el !== observed && ro) {
        if (observed) ro.unobserve(observed);
        if (el) ro.observe(el);
      }
      observed = el;
      const r = el?.getBoundingClientRect() ?? null;
      const rect = r && (r.width > 0 || r.height > 0) ? r : null;
      const box = from.current?.getBoundingClientRect();
      const lean = rect && box ? leanBetween(box, rect) : 0;
      setInfo((prev) => (sameRect(prev.rect, rect) && prev.lean === lean ? prev : { rect, lean }));
    };
    function schedule() {
      if (!raf) raf = requestAnimationFrame(measure);
    }

    measure();
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule);
    mo?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [selector, from]);

  return info;
}

/**
 * Soft cyan ring around a host element. Purely visual: fixed position,
 * pointer-events none, never moves or restyles the host element.
 */
export function Highlight({ rect, still }: { rect: DOMRect | null; still: boolean }) {
  if (!rect || rect.width === 0) return null;
  const pad = 6;
  return (
    <div className={`mnemo-highlight${still ? ' mnemo-highlight--still' : ''}`} aria-hidden="true"
      style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
  );
}
