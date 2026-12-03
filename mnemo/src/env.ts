/** Browser environment hooks: media queries and the low-FPS probe. */
import { useEffect, useState, useSyncExternalStore } from 'react';

interface MediaStore {
  subscribe: (cb: () => void) => () => void;
  get: () => boolean;
}
// one stable store per query: useSyncExternalStore resubscribes whenever `subscribe` changes identity
const stores = new Map<string, MediaStore>();
function mediaStore(q: string): MediaStore {
  let s = stores.get(q);
  if (!s) {
    s = {
      subscribe: (cb) => {
        const mq = window.matchMedia?.(q);
        mq?.addEventListener('change', cb);
        return () => mq?.removeEventListener('change', cb);
      },
      get: () => window.matchMedia?.(q).matches ?? false,
    };
    stores.set(q, s);
  }
  return s;
}
const serverFalse = () => false;

export function useMedia(q: string): boolean {
  const s = mediaStore(q);
  return useSyncExternalStore(s.subscribe, s.get, serverFalse);
}

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
export const SMALL_SCREEN = '(max-width: 640px)';

export const LOW_FPS = { delayMs: 4000, sampleMs: 3000, threshold: 40, maxGapMs: 250 } as const;

/**
 * True when the page renders under `threshold` fps during a visible sample (after `delayMs`).
 * Only frame deltas count, and gaps over `maxGapMs` (hidden tab, throttling) are discarded,
 * so time spent in the background never reads as "slow". Re-evaluated when `active` changes.
 */
export function useLowFps(active: boolean): boolean {
  const [low, setLow] = useState(false);
  useEffect(() => {
    setLow(false);
    if (!active) return;
    let raf = 0;
    let delay: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let frames = 0;
    let measured = 0;
    const step = (t: number) => {
      if (last) {
        const dt = t - last;
        if (dt <= LOW_FPS.maxGapMs) {
          frames++;
          measured += dt;
        }
      }
      last = t;
      if (measured < LOW_FPS.sampleMs) {
        raf = requestAnimationFrame(step);
        return;
      }
      setLow((frames * 1000) / measured < LOW_FPS.threshold);
    };
    const begin = () => {
      if (document.visibilityState === 'hidden') return; // wait for visibilitychange
      raf = requestAnimationFrame(step);
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      last = 0; // a hidden period never counts
      if (delay === undefined && measured < LOW_FPS.sampleMs) begin();
    };
    delay = setTimeout(() => {
      delay = undefined;
      begin();
    }, LOW_FPS.delayMs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(delay);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);
  return low;
}
