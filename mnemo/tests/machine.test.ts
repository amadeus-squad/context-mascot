import { describe, expect, it } from 'vitest';
import { LINES } from '../src/content';
import { initialState, isAsleep, poseOf, reducer, viewOf, type Bubble } from '../src/machine';

const line = (state: Bubble['line']['state'] = 'talk') => ({ ...LINES[0]!, state });
const bubble = (over: Partial<Bubble> = {}): Bubble => ({
  line: line(), text: 'Bonjour', trigger: 'gate.enter', spontaneous: true, shownAt: 0, ...over,
});

describe('machine', () => {
  it('starts idle and expanded', () => {
    const s = initialState();
    expect(poseOf(s, 0)).toBe('idle');
    expect(viewOf(s, 0)).toBe('expanded');
  });

  it('SAY shows the line pose; DISMISS returns to idle', () => {
    let s = reducer(initialState(), { type: 'SAY', bubble: bubble({ line: line('point') }) });
    expect(poseOf(s, 0)).toBe('point');
    s = reducer(s, { type: 'DISMISS' });
    expect(poseOf(s, 0)).toBe('idle');
    expect(s.bubble).toBeNull();
  });

  it('quiet mode ignores spontaneous lines but answers questions', () => {
    let s = reducer(initialState(), { type: 'SET_MODE', mode: 'quiet' });
    s = reducer(s, { type: 'SAY', bubble: bubble() });
    expect(s.bubble).toBeNull();
    s = reducer(s, { type: 'ASK', bubble: bubble({ spontaneous: false }), now: 0, thinkMs: 700 });
    expect(poseOf(s, 100)).toBe('think');
    s = reducer(s, { type: 'TICK', now: 800 });
    expect(s.bubble?.text).toBe('Bonjour');
    expect(poseOf(s, 800)).toBe('talk');
  });

  it('off mode sleeps docked, clears the bubble and ignores lines', () => {
    let s = reducer(initialState(), { type: 'SAY', bubble: bubble() });
    s = reducer(s, { type: 'SET_MODE', mode: 'off' });
    expect(s.bubble).toBeNull();
    expect(poseOf(s, 0)).toBe('sleep');
    expect(viewOf(s, 0)).toBe('docked');
    s = reducer(s, { type: 'SAY', bubble: bubble({ spontaneous: false }) });
    expect(s.bubble).toBeNull();
    s = reducer(s, { type: 'ASK', bubble: bubble(), now: 0, thinkMs: 1 });
    expect(s.pending).toBeNull();
  });

  it('TOGGLE_MUTE sleeps then wakes to the previous mode', () => {
    let s = reducer(initialState('quiet'), { type: 'TOGGLE_MUTE', now: 0 });
    expect(s.mode).toBe('off');
    s = reducer(s, { type: 'TOGGLE_MUTE', now: 0 });
    expect(s.mode).toBe('quiet');
  });

  it('snooze sleeps for the given time then wakes on TICK', () => {
    let s = reducer(initialState(), { type: 'SNOOZE', now: 1000, ms: 900_000 });
    expect(isAsleep(s, 2000)).toBe(true);
    expect(poseOf(s, 2000)).toBe('sleep');
    s = reducer(s, { type: 'TICK', now: 901_000 });
    expect(s.snoozeUntil).toBeNull();
    expect(poseOf(s, 901_000)).toBe('idle');
  });

  it('happy overrides the pose for its duration, but not while asleep', () => {
    let s = reducer(initialState(), { type: 'HAPPY', now: 0, ms: 1800 });
    expect(poseOf(s, 500)).toBe('happy');
    expect(poseOf(s, 1900)).toBe('idle');
    s = reducer(initialState('off'), { type: 'HAPPY', now: 0, ms: 1800 });
    expect(s.happyUntil).toBeNull();
  });

  it('menu and settings are mutually exclusive', () => {
    let s = reducer(initialState(), { type: 'MENU', open: true });
    s = reducer(s, { type: 'SETTINGS', open: true });
    expect(s.menuOpen).toBe(false);
    expect(s.settingsOpen).toBe(true);
  });
});
