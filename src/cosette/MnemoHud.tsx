import { useEffect } from "react";
import { LINES } from "./lines";
import { useVoiceSync } from "./voice";
import { progressOf, useMnemoStore } from "./useMnemoStore";
import "./mnemo.css";

const R = 9;
const C = 2 * Math.PI * R;

/** « Muette » ↔ « Bavarde » (M key or button): silenced first, so the voice never starts "je me tais" */
function toggleQuiet() {
  const st = useMnemoStore.getState();
  const goingQuiet = !st.quiet;
  st.toggleQuiet();
  st.say(goingQuiet ? LINES.quietOn : LINES.quietOff, false);
}

/** while she hides: how close the player is, from far to hot */
function objectiveLine(warmth: number) {
  if (warmth > 0.85) return LINES.hot;
  return warmth > 0.45 ? LINES.warm : LINES.hint;
}

/** Top-centre objective + memory counter, keyboard (E talk, M quiet) and the screen-reader live copy. */
export function MnemoHud() {
  const phase = useMnemoStore((s) => s.phase);
  const warmth = useMnemoStore((s) => s.warmth);
  const collected = useMnemoStore((s) => s.collected);
  const bubble = useMnemoStore((s) => s.bubble);
  const quiet = useMnemoStore((s) => s.quiet);
  const view = useMnemoStore((s) => s.view);
  useVoiceSync();
  const p = progressOf(collected);
  const n = collected.filter(Boolean).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const st = useMnemoStore.getState();
      if (e.code === "KeyE") st.requestTalk();
      if (e.code === "KeyM") {
        toggleQuiet();
      }
      if (e.code === "KeyV") st.toggleView();
      if (e.code === "Escape") st.dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const objective = phase === "hidden" ? objectiveLine(warmth).text : null;

  return (
    <div className="mnemoHud" lang="fr">
      {objective ? (
        <div className="mnemoHudPill" style={{ ["--warmth" as string]: warmth }}>
          <span className="mnemoHudDot" aria-hidden="true" />
          {objective}
        </div>
      ) : (
        <div className="mnemoHudPill">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <circle cx="13" cy="13" r={R} fill="none" stroke="rgba(127,231,255,.25)" strokeWidth="3" />
            <circle cx="13" cy="13" r={R} fill="none" stroke="#46e6ff" strokeWidth="3" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 13 13)" />
          </svg>
          <span>Souvenirs <b>{n}/{collected.length}</b></span>
          <button type="button" className="mnemoHudBtn" onClick={() => useMnemoStore.getState().requestTalk()}>
            Parler <kbd>E</kbd>
          </button>
          <button type="button" className="mnemoHudBtn" aria-pressed={quiet}
            onClick={toggleQuiet}>
            {quiet ? "Muette" : "Bavarde"} <kbd>M</kbd>
          </button>
          <button type="button" className="mnemoHudBtn" onClick={() => useMnemoStore.getState().toggleView()}>
            {view === "first" ? "1re personne" : "3e personne"} <kbd>V</kbd>
          </button>
        </div>
      )}
      <div className="mnemoSr" aria-live="polite" aria-atomic="true">{bubble ? `Cosette : ${bubble.text}` : ""}</div>
    </div>
  );
}
