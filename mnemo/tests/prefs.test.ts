import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, loadPrefs, PREFS_KEY, savePrefs } from '../src/prefs';
import { isAsleep } from '../src/sleep';

describe('prefs', () => {
  beforeEach(() => localStorage.clear());

  it('defaults: on, not snoozed, voice off', () => {
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.voice).toBe(false);
  });

  it('round-trips through localStorage', () => {
    savePrefs({ mode: 'quiet', snoozeUntil: null, voice: true });
    expect(loadPrefs()).toEqual({ mode: 'quiet', snoozeUntil: null, voice: true });
  });

  it('drops an expired snooze, keeps a running one', () => {
    savePrefs({ mode: 'on', snoozeUntil: 1_000, voice: false });
    expect(loadPrefs(2_000).snoozeUntil).toBeNull();
    expect(loadPrefs(500).snoozeUntil).toBe(1_000);
  });

  it('tolerates corrupt or foreign data', () => {
    localStorage.setItem(PREFS_KEY, '{not json');
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    localStorage.setItem(PREFS_KEY, JSON.stringify({ mode: 'loud', voice: 'yes' }));
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });

  it('isAsleep covers off and snooze', () => {
    expect(isAsleep({ mode: 'off', snoozeUntil: null }, 0)).toBe(true);
    expect(isAsleep({ mode: 'on', snoozeUntil: 10 }, 5)).toBe(true);
    expect(isAsleep({ mode: 'on', snoozeUntil: 10 }, 15)).toBe(false);
  });
});
