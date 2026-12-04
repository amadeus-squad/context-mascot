/**
 * Cosette's voice: pre-recorded clips of her Qwen3-TTS voice (context-mascot, scripts/build-voice-qwen.py --target game).
 * Plays a line's clips in a row (a line with numbers = fixed chunks + number clips), all preloaded.
 * Driven by the store: a new bubble speaks, a closed bubble or « Muette » stops it.
 * `speaking()` is true from the start of a line until its last clip ends (or fails): the 3D `talk` clip follows it.
 *
 * Switched on by the environment (.env, see .env.example):
 *   VITE_COSETTE_VOICE=on          clips served with the site (public/mnemo/voice/)
 *   VITE_COSETTE_VOICE_URL=https://…/voice/   clips served from elsewhere (also switches the voice on)
 * Without either, or when a clip cannot load or play, Cosette stays silent: no error, the bubble still shows.
 */
import { useEffect } from "react";
import { setVoiceBusy, useMnemoStore } from "./useMnemoStore";

/** where the clips are, or null when the voice is off */
export function voiceBase(env: Record<string, string | boolean | undefined> = import.meta.env): string | null {
  const url = typeof env.VITE_COSETTE_VOICE_URL === "string" ? env.VITE_COSETTE_VOICE_URL.trim() : "";
  if (url) return url.endsWith("/") ? url : `${url}/`;
  return env.VITE_COSETTE_VOICE === "on" ? `${String(env.BASE_URL ?? "/")}mnemo/voice/` : null;
}

const BASE = voiceBase();

/** recorded speed: a faster playbackRate can shift the pitch on some browsers */
const RATE = 1;

let current: { audios: HTMLAudioElement[]; done: boolean } | null = null;

export const speaking = () => current !== null && !current.done;
setVoiceBusy(speaking);

export function stopVoice() {
  if (!current) return;
  current.done = true;
  for (const a of current.audios) {
    a.onended = null;
    a.onerror = null;
    a.pause();
    a.removeAttribute("src");
    a.load();
  }
  current = null;
}

export function speak(ids: string[], base: string | null = BASE) {
  stopVoice();
  if (!base || typeof Audio === "undefined" || ids.length === 0) return;
  const audios = ids.map((id) => {
    const a = new Audio(`${base}${id}.ogg`);
    a.preload = "auto";
    a.playbackRate = RATE;
    return a;
  });
  const run = { audios, done: false };
  current = run;
  const end = () => {
    if (current === run) stopVoice();
  };
  const playAt = (k: number) => {
    if (run.done) return;
    const a = audios[k];
    if (!a) return end();
    a.onended = () => playAt(k + 1);
    a.onerror = end; // missing / undecodable clip: the text stays, the voice stops
    a.play().catch((e: unknown) => {
      // autoplay refused (no key press / click yet): say it at the first interaction if it is still shown
      if (!run.done && k === 0 && base === BASE && e instanceof DOMException && e.name === "NotAllowedError") waitForGesture(ids);
      end();
    });
  };
  playAt(0);
}

let pending: string[] | null = null;
/** stops waiting for a gesture (no listener left behind once the HUD is gone) */
let cancelGesture: (() => void) | null = null;
function waitForGesture(ids: string[]) {
  const first = pending === null;
  pending = ids;
  if (!first) return;
  const cancel = () => {
    window.removeEventListener("keydown", go, true);
    window.removeEventListener("pointerdown", go, true);
    pending = null;
    cancelGesture = null;
  };
  const go = () => {
    const ids2 = pending;
    cancel();
    const st = useMnemoStore.getState();
    if (ids2 && st.bubble?.voice === ids2 && !st.quiet) speak(ids2);
  };
  cancelGesture = cancel;
  window.addEventListener("keydown", go, true);
  window.addEventListener("pointerdown", go, true);
}

/** Mount once (HUD): speaks each new bubble unless Cosette is « Muette ». */
export function useVoiceSync() {
  useEffect(() => {
    const unsub = useMnemoStore.subscribe((st, prev) => {
      if (st.quiet && !prev.quiet) stopVoice();
      if (st.bubble === prev.bubble) return;
      if (!st.bubble) return stopVoice();
      if (st.quiet || !st.bubble.voice) return stopVoice();
      speak(st.bubble.voice);
    });
    return () => {
      unsub();
      cancelGesture?.();
      stopVoice();
    };
  }, []);
}
