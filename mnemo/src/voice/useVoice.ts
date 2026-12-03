/**
 * Voice playback with lip-sync. Plain HTMLAudioElement (the host has no Howler).
 * Files are lazy: the opus file and its lip-sync JSON are fetched only when a line plays.
 * Off by default; when off, Mnémo still "talks" with a 5.5 fps mouth loop.
 *
 * This hook owns the speaking state (the machine does not): `speaking` is true from `play`
 * until the clip ends, errors, is refused, or the line changes — whichever comes first.
 */
import { useEffect, useRef, useState } from 'react';
import { loadLipSync, voiceUrl } from '../assets';

export interface VoiceState {
  /** current viseme while audio plays, else null */
  viseme: number | null;
  speaking: boolean;
}

const SILENT: VoiceState = { viseme: null, speaking: false };

export function useVoice(lineId: string | null, enabled: boolean, onEnd?: () => void): VoiceState {
  const [state, setState] = useState<VoiceState>(SILENT);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    if (!enabled || !lineId) return;
    const src = voiceUrl(lineId);
    if (!src) return;
    let raf = 0;
    let cancelled = false;
    let done = false;
    const audio = new Audio(src);
    audio.preload = 'auto';

    /** single terminal path: natural end, media error or refused autoplay */
    const finish = (notify: boolean) => {
      if (done || cancelled) return;
      done = true;
      cancelAnimationFrame(raf);
      setState(SILENT);
      if (notify) endRef.current?.();
    };
    const playing = () => !cancelled && !done && !audio.paused && !audio.ended;

    const start = async () => {
      const sync = await loadLipSync(lineId).catch(() => null);
      if (cancelled) return;
      const tick = () => {
        // a frame queued before `ended`/`error` must not flip the state back to speaking
        if (!playing()) return;
        if (sync) {
          const i = Math.floor(audio.currentTime * sync.fps);
          const v = Number(sync.v[i] ?? '0');
          setState((s) => (s.viseme === v && s.speaking ? s : { viseme: v, speaking: true }));
        }
        raf = requestAnimationFrame(tick);
      };
      audio.onplay = () => {
        if (cancelled || done) return;
        setState({ viseme: 0, speaking: true });
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(true);
      audio.onabort = () => finish(false);
      try {
        await audio.play();
      } catch {
        // autoplay refused or decode error: text stays, mouth loop takes over
        finish(false);
      }
    };
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      audio.onplay = audio.onended = audio.onerror = audio.onabort = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setState(SILENT);
    };
  }, [lineId, enabled]);

  return state;
}
