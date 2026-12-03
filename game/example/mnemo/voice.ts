/**
 * Cosette's voice in the game: the same Qwen3-TTS voice as the 2D module (scripts/build-voice-qwen.py --target game).
 * Plays a line's clips in a row (a line with numbers = fixed chunks + number clips), all preloaded.
 * Driven by the store: a new bubble speaks, a closed bubble or « Muette » stops it.
 * `speaking()` is true from the start of a line until its last clip ends (or fails): the 3D `talk` clip follows it.
 */
import { useEffect } from "react";
import { useMnemoStore } from "./useMnemoStore";

const BASE = `${import.meta.env.BASE_URL}mnemo/voice/`;

const RATE = 1.08;

let current: { audios: HTMLAudioElement[]; done: boolean } | null = null;

export const speaking = () => current !== null && !current.done;

export function stopVoice() {
  if (!current) return;
  current.done = true;
  for (const a of current.audios) {
    a.onended = a.onerror = null;
    a.pause();
    a.removeAttribute("src");
    a.load();
  }
  current = null;
}

export function speak(ids: string[]) {
  stopVoice();
  if (typeof Audio === "undefined" || ids.length === 0) return;
  const audios = ids.map((id) => {
    const a = new Audio(`${BASE}${id}.ogg`);
    a.preload = "auto";
    a.playbackRate = RATE; // a touch livelier than the recording, same pitch
    a.preservesPitch = true;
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
      if (k === 0 && e instanceof DOMException && e.name === "NotAllowedError") waitForGesture(ids);
      end();
    });
  };
  playAt(0);
}

let pending: string[] | null = null;
function waitForGesture(ids: string[]) {
  const first = pending === null;
  pending = ids;
  if (!first) return;
  const go = () => {
    window.removeEventListener("keydown", go, true);
    window.removeEventListener("pointerdown", go, true);
    const ids2 = pending;
    pending = null;
    const st = useMnemoStore.getState();
    if (ids2 && st.bubble?.voice === ids2 && !st.quiet) speak(ids2);
  };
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
      stopVoice();
    };
  }, []);
}
