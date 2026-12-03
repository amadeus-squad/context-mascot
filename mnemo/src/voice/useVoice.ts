/**
 * Voice playback with lip-sync. Plain HTMLAudioElement (the host has no Howler).
 * Files are lazy: the opus file and its lip-sync JSON are fetched only when a line plays.
 * Off by default; when off, Mnémo still "talks" with a 5.5 fps mouth loop.
 */
import { useEffect, useRef, useState } from 'react';
import { loadLipSync, voiceUrl } from '../assets';

export interface VoiceState {
  /** current viseme while audio plays, else null */
  viseme: number | null;
  speaking: boolean;
}

export function useVoice(lineId: string | null, enabled: boolean, onEnd: () => void): VoiceState {
  const [state, setState] = useState<VoiceState>({ viseme: null, speaking: false });
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    if (!enabled || !lineId) return;
    const src = voiceUrl(lineId);
    if (!src) return;
    let raf = 0;
    let cancelled = false;
    const audio = new Audio(src);
    audio.preload = 'auto';

    const start = async () => {
      const sync = await loadLipSync(lineId).catch(() => null);
      if (cancelled) return;
      const tick = () => {
        if (cancelled) return;
        if (sync) {
          const i = Math.floor(audio.currentTime * sync.fps);
          const v = Number(sync.v[i] ?? '0');
          setState((s) => (s.viseme === v && s.speaking ? s : { viseme: v, speaking: true }));
        }
        if (!audio.paused && !audio.ended) raf = requestAnimationFrame(tick);
      };
      audio.onplay = () => {
        setState({ viseme: 0, speaking: true });
        raf = requestAnimationFrame(tick);
      };
      audio.onended = () => {
        setState({ viseme: null, speaking: false });
        endRef.current();
      };
      try {
        await audio.play();
      } catch {
        // autoplay refused or decode error: text stays, mouth loop takes over
        setState({ viseme: null, speaking: false });
      }
    };
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      audio.pause();
      audio.src = '';
      setState({ viseme: null, speaking: false });
    };
  }, [lineId, enabled]);

  return state;
}
