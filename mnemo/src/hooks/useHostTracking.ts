/**
 * Follows the host between snapshots (refs only: no re-render) and builds the pure
 * `RuleContext` the rules need: time in scene/route/detail, user idleness, route history,
 * and one-shot signals (restored, first restoration, milestones, book closed).
 */
import { useCallback, useEffect, useRef } from 'react';
import { crossedMilestones, emptyMemory, isBackAndForth, SIGNAL_TTL_MS, type RuleContext, type Signal } from '../rules';
import type { MnemoSnapshot } from '../types';

export interface Tracking {
  lastInput: number;
  sceneStart: number;
  routeStart: number;
  detailStart: number;
  history: [string, number][];
  signals: Map<Signal, number>;
  mem: ReturnType<typeof emptyMemory>;
  prev: MnemoSnapshot | null;
}

const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const MOVE_THROTTLE_MS = 500;
const HISTORY = 12;

export function useHostTracking(snap: MnemoSnapshot, lowFps: boolean, onRestored: (time: number) => void) {
  const track = useRef<Tracking>({
    lastInput: Date.now(),
    sceneStart: Date.now(),
    routeStart: Date.now(),
    detailStart: 0,
    history: [],
    signals: new Map(),
    mem: emptyMemory(),
    prev: null,
  });
  const restoredRef = useRef(onRestored);
  restoredRef.current = onRestored;

  // snapshot diff → timers and signals
  useEffect(() => {
    const t = track.current;
    const p = t.prev;
    const time = Date.now();
    if (!p || p.route !== snap.route) {
      t.routeStart = time;
      t.history = [...t.history.slice(-(HISTORY - 1)), [snap.route, time]];
    }
    if (!p || p.scene !== snap.scene) t.sceneStart = time;
    if (snap.detail !== 'none' && (!p || p.detail === 'none')) t.detailStart = time;
    if (snap.detail === 'none') t.detailStart = 0;
    if (p && p.detail === 'book' && snap.detail !== 'book') t.signals.set('bookClosed', time);
    if (p && snap.restored > p.restored) {
      t.signals.set('restored', time);
      if (p.restored === 0) t.signals.set('restored.first', time);
      const before = p.total > 0 ? p.restored / p.total : 0;
      const after = snap.total > 0 ? snap.restored / snap.total : 0;
      for (const s of crossedMilestones(before, after)) t.signals.set(s, time);
      restoredRef.current(time);
    }
    t.prev = snap;
  }, [snap]);

  // user input = "busy"; messages yield to the user
  useEffect(() => {
    const mark = () => {
      track.current.lastInput = Date.now();
    };
    INPUT_EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    let lastMove = 0;
    const move = () => {
      const t = Date.now();
      if (t - lastMove > MOVE_THROTTLE_MS) {
        lastMove = t;
        mark();
      }
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      INPUT_EVENTS.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
      window.removeEventListener('pointermove', move);
    };
  }, []);

  const context = useCallback((time: number): RuleContext => {
    const t = track.current;
    for (const [s, at] of t.signals) if (time - at > SIGNAL_TTL_MS) t.signals.delete(s);
    return {
      snap,
      now: time,
      idleMs: time - t.lastInput,
      sceneMs: time - t.sceneStart,
      routeMs: time - t.routeStart,
      detailMs: t.detailStart ? time - t.detailStart : 0,
      signals: t.signals,
      backAndForth: isBackAndForth(t.history, time),
      lowFps,
    };
  }, [snap, lowFps]);

  return { track, context };
}
