/** User preferences, persisted in localStorage under `mnemo.prefs`. Tolerant to corrupt data. */
import { z } from 'zod';
import type { Mode } from './types';

export const PREFS_KEY = 'mnemo.prefs';

export interface Prefs {
  mode: Mode;
  /** Epoch ms until which Mnémo sleeps, or null. */
  snoozeUntil: number | null;
  /** Voice playback. Off by default (autoplay rules); text is always shown. */
  voice: boolean;
}

export const DEFAULT_PREFS: Prefs = { mode: 'on', snoozeUntil: null, voice: false };

const schema = z.object({
  mode: z.enum(['on', 'quiet', 'off']),
  snoozeUntil: z.number().finite().nullable(),
  voice: z.boolean(),
});

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // private mode / blocked storage
  }
}

export function loadPrefs(now = Date.now()): Prefs {
  try {
    const raw = storage()?.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = schema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { ...DEFAULT_PREFS };
    const p = parsed.data;
    // an expired snooze is dropped on load
    return { ...p, snoozeUntil: p.snoozeUntil !== null && p.snoozeUntil > now ? p.snoozeUntil : null };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: Prefs): void {
  try {
    storage()?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* quota or blocked: preferences simply won't persist */
  }
}

export const isAsleep = (p: Pick<Prefs, 'mode' | 'snoozeUntil'>, now: number) =>
  p.mode === 'off' || (p.snoozeUntil !== null && p.snoozeUntil > now);
