/** Preferences that follow the machine (mode, snooze) plus the voice toggle, persisted by one effect. */
import { useEffect, useState } from 'react';
import { loadPrefs, savePrefs, type Prefs } from '../prefs';
import type { Mode } from '../types';

export function usePrefs(mode: Mode, snoozeUntil: number | null) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  // updaters stay pure; one effect owns the write (StrictMode may replay updaters)
  useEffect(() => {
    setPrefs((p) => (p.mode === mode && p.snoozeUntil === snoozeUntil ? p : { ...p, mode, snoozeUntil }));
  }, [mode, snoozeUntil]);
  useEffect(() => savePrefs(prefs), [prefs]);
  const setVoice = (voice: boolean) => setPrefs((p) => ({ ...p, voice }));
  return { prefs, setVoice };
}
