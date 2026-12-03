/** The one rule for "Mnémo is asleep": muted, or snoozed until a later time. */
import type { Mode } from './types';

export interface SleepState {
  mode: Mode;
  snoozeUntil: number | null;
}

export const isAsleep = (s: SleepState, now: number): boolean =>
  s.mode === 'off' || (s.snoozeUntil !== null && s.snoozeUntil > now);
