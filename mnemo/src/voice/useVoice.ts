/**
 * Voice playback with lip-sync. Plain HTMLAudioElement (the host has no Howler).
 * Files are lazy: a clip and its lip-sync JSON are fetched only when a line plays.
 * A clip is one file, or several parts chained (a line with values: fixed chunks + value clips).
 * Clips are tried best first (Qwen3-TTS, then Piper): a clip that cannot load or decode
 * before it starts hands over to the next one. A refused autoplay stops there (the next would be refused too).
 * Off by default; when off, Mnémo still "talks" with a 5.5 fps mouth loop.
 *
 * This hook owns the speaking state (the machine does not): `speaking` is true from `play`
 * until the clip ends, errors, is refused, or the line changes — whichever comes first.
 */
import { useEffect, useRef, useState } from 'react';
import { voiceClips } from '../assets';

export interface VoiceState {
  /** current viseme while audio plays, else null */
  viseme: number | null;
  speaking: boolean;
  /**
   * the line has a voice clip that is loading, playing or finished: the mouth follows the audio
   * (closed before and after it) instead of the generic loop
   */
  voiced: boolean;
}

const SILENT: VoiceState = { viseme: null, speaking: false, voiced: false };
const VOICED_QUIET: VoiceState = { viseme: null, speaking: false, voiced: true };

/** @param voiceKey a line id or a chained-parts key (voice/parts.ts), null for no voice */
export function useVoice(voiceKey: string | null, enabled: boolean, onEnd?: () => void): VoiceState {
  const [state, setState] = useState<VoiceState>(SILENT);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    if (!enabled || !voiceKey) return;
    const clips = voiceClips(voiceKey);
    if (clips.length === 0) return;
    let raf = 0;
    let cancelled = false;
    let done = false;
    let audios: HTMLAudioElement[] = [];
    setState(VOICED_QUIET);

    const release = (a: HTMLAudioElement) => {
      a.onplay = a.onended = a.onerror = a.onabort = null;
      a.pause();
      a.removeAttribute('src');
      a.load();
    };

    /** single terminal path: natural end, media error, refused autoplay or no playable clip */
    const finish = (notify: boolean, voiced: boolean) => {
      if (done || cancelled) return;
      done = true;
      cancelAnimationFrame(raf);
      setState(voiced ? VOICED_QUIET : SILENT);
      if (notify) endRef.current?.();
    };

    const tryClip = async (i: number): Promise<void> => {
      const clip = clips[i];
      if (!clip) return finish(false, false); // every clip failed: text stays, mouth loop takes over
      // every segment is created (and preloaded) up front so chained parts follow without a gap
      const segs = clip.segments.map((seg) => {
        const a = new Audio(seg.src);
        a.preload = 'auto';
        return a;
      });
      audios = segs;
      let k = 0; // segment playing
      let started = false;
      let handedOver = false;
      const next = () => {
        if (handedOver || cancelled || done) return;
        handedOver = true;
        segs.forEach(release);
        void tryClip(i + 1);
      };
      const live = () => !cancelled && !done && !handedOver;

      const syncs = await Promise.all(clip.segments.map((seg) => seg.sync().catch(() => null)));
      if (!live()) return;
      const tick = () => {
        const a = segs[k]!;
        // a frame queued before `ended`/`error` must not flip the state back to speaking
        if (!live() || a.paused || a.ended) return;
        const sync = syncs[k];
        if (sync) {
          const f = Math.floor(a.currentTime * sync.fps);
          const v = Number(sync.v[f] ?? '0');
          setState((s) => (s.viseme === v && s.speaking ? s : { viseme: v, speaking: true, voiced: true }));
        }
        raf = requestAnimationFrame(tick);
      };

      const playSegment = async (a: HTMLAudioElement) => {
        a.onplay = () => {
          if (!live()) return;
          started = true;
          setState((s) => (s.speaking ? s : { viseme: 0, speaking: true, voiced: true }));
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(tick);
        };
        a.onended = () => {
          if (!live()) return;
          if (k + 1 >= segs.length) return finish(true, true);
          // still speaking between parts: close the mouth until the next one starts
          setState({ viseme: 0, speaking: true, voiced: true });
          k++;
          void playSegment(segs[k]!);
        };
        // before the line starts, a broken clip hands over to the fallback; mid-line, it just ends
        a.onerror = () => (started ? finish(true, true) : next());
        a.onabort = () => finish(false, started);
        try {
          await a.play();
        } catch (e) {
          if (!live()) return;
          if (e instanceof DOMException && e.name === 'NotAllowedError') finish(false, started);
          else if (started) finish(true, true);
          else next();
        }
      };
      void playSegment(segs[0]!);
    };
    void tryClip(0);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      audios.forEach(release);
      setState(SILENT);
    };
  }, [voiceKey, enabled]);

  return state;
}
