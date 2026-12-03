/**
 * Mnémo's state machine: a pure reducer.
 *
 * Inputs are events (from rules, the user, the voice player, a clock tick).
 * The visible pose is derived with `poseOf`, never stored, so it can't drift.
 *
 *   awake  ──(mode off | snooze)──▶ asleep (docked, pose "sleep")
 *   asleep ──(WAKE | snooze ends)─▶ awake  (expanded)
 *   awake: idle ⇄ bubble(line.state) ; HAPPY overrides for happyMs ; THINK for thinkMs before an answer
 */
import type { Line } from './content';
import type { Mode, Pose } from './types';

export interface Bubble {
  line: Line;
  /** text after {placeholders} were filled */
  text: string;
  trigger: string;
  spontaneous: boolean;
  shownAt: number;
}

export interface MachineState {
  mode: Mode;
  snoozeUntil: number | null;
  /** mode to restore on wake (never "off") */
  lastAwakeMode: Exclude<Mode, 'off'>;
  bubble: Bubble | null;
  /** an answer waiting behind a short "think" pose */
  pending: Bubble | null;
  thinkUntil: number | null;
  happyUntil: number | null;
  menuOpen: boolean;
  settingsOpen: boolean;
  speaking: boolean;
}

export type MachineEvent =
  | { type: 'SAY'; bubble: Bubble }
  | { type: 'ASK'; bubble: Bubble; now: number; thinkMs: number }
  | { type: 'DISMISS' }
  | { type: 'SET_MODE'; mode: Mode }
  | { type: 'SNOOZE'; now: number; ms: number }
  | { type: 'WAKE' }
  | { type: 'TOGGLE_MUTE'; now: number }
  | { type: 'HAPPY'; now: number; ms: number }
  | { type: 'MENU'; open: boolean }
  | { type: 'SETTINGS'; open: boolean }
  | { type: 'SPEAKING'; on: boolean }
  | { type: 'TICK'; now: number };

export function initialState(mode: Mode = 'on', snoozeUntil: number | null = null): MachineState {
  return {
    mode,
    snoozeUntil,
    lastAwakeMode: mode === 'off' ? 'on' : mode,
    bubble: null,
    pending: null,
    thinkUntil: null,
    happyUntil: null,
    menuOpen: false,
    settingsOpen: false,
    speaking: false,
  };
}

export const asleep = (s: Pick<MachineState, 'mode' | 'snoozeUntil'>, now: number) =>
  s.mode === 'off' || (s.snoozeUntil !== null && s.snoozeUntil > now);

const quiet = (s: MachineState): MachineState => ({
  ...s, bubble: null, pending: null, thinkUntil: null, menuOpen: false, settingsOpen: false, speaking: false,
});

export function reducer(s: MachineState, e: MachineEvent): MachineState {
  switch (e.type) {
    case 'SAY':
      if (asleep(s, e.bubble.shownAt) || (e.bubble.spontaneous && s.mode !== 'on')) return s;
      return { ...s, bubble: e.bubble, pending: null, thinkUntil: null };
    case 'ASK':
      // a user question: always answered (even in "quiet"), after a short think
      if (asleep(s, e.now)) return s;
      return { ...s, bubble: null, pending: e.bubble, thinkUntil: e.now + e.thinkMs, menuOpen: false };
    case 'DISMISS':
      return { ...s, bubble: null, pending: null, thinkUntil: null, speaking: false };
    case 'SET_MODE':
      if (e.mode === 'off') return { ...quiet(s), mode: 'off', snoozeUntil: null };
      return { ...s, mode: e.mode, lastAwakeMode: e.mode, snoozeUntil: null };
    case 'SNOOZE':
      return { ...quiet(s), snoozeUntil: e.now + e.ms };
    case 'WAKE':
      return { ...s, mode: s.mode === 'off' ? s.lastAwakeMode : s.mode, snoozeUntil: null };
    case 'TOGGLE_MUTE':
      return asleep(s, e.now) ? reducer(s, { type: 'WAKE' }) : reducer(s, { type: 'SET_MODE', mode: 'off' });
    case 'HAPPY':
      if (asleep(s, e.now)) return s;
      return { ...s, happyUntil: e.now + e.ms };
    case 'MENU':
      return { ...s, menuOpen: e.open, settingsOpen: e.open ? false : s.settingsOpen };
    case 'SETTINGS':
      return { ...s, settingsOpen: e.open, menuOpen: e.open ? false : s.menuOpen };
    case 'SPEAKING':
      return { ...s, speaking: e.on };
    case 'TICK': {
      let next = s;
      if (s.snoozeUntil !== null && s.snoozeUntil <= e.now) next = { ...next, snoozeUntil: null };
      if (s.happyUntil !== null && s.happyUntil <= e.now) next = { ...next, happyUntil: null };
      if (s.thinkUntil !== null && s.thinkUntil <= e.now) {
        next = { ...next, thinkUntil: null, bubble: s.pending ? { ...s.pending, shownAt: e.now } : next.bubble, pending: null };
      }
      return next;
    }
  }
}

/** The pose to display. */
export function poseOf(s: MachineState, now: number): Pose {
  if (asleep(s, now)) return 'sleep';
  if (s.happyUntil !== null && s.happyUntil > now) return 'happy';
  if (s.thinkUntil !== null && s.thinkUntil > now) return 'think';
  if (s.bubble) return s.bubble.line.state === 'idle' || s.bubble.line.state === 'sleep' ? 'talk' : s.bubble.line.state;
  return 'idle';
}

export const viewOf = (s: MachineState, now: number): 'docked' | 'expanded' => (asleep(s, now) ? 'docked' : 'expanded');
