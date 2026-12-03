import { create } from "zustand";
import type { Line } from "./lines";

export type MnemoClip = "idle" | "talk" | "think" | "point" | "celebrate" | "sleep" | "wake" | "appear" | "disappear";
export type MnemoPhase = "hidden" | "following";
export type MnemoView = "first" | "third";

/** true: Mnémo starts asleep in the map and must be found; false: he is with the hero from the start */
export const FIND_MODE = false;

export interface Bubble {
  text: string;
  /** voice clip ids played in a row, null = text only */
  voice: string[] | null;
  id: number;
  /** spontaneous lines can be silenced with M; answers to the player always show */
  spontaneous: boolean;
}

/** Where the faded memories wait (map coordinates, on the ground). */
export const MEMORY_SPOTS: readonly [number, number, number][] = [
  [12, 1.2, -48],
  [-18, 1.2, -24],
  [16, 1.2, 16],
  [-12, 1.2, 52],
  [6, 1.2, 82],
];
/** Where Mnémo sleeps until the player finds him. */
export const SLEEP_SPOT: [number, number, number] = [-11, 0.45, -42];

interface MnemoState {
  phase: MnemoPhase;
  collected: boolean[];
  bubble: Bubble | null;
  quiet: boolean;
  /** "warmth" of the search, 0 far … 1 next to him (HUD only) */
  warmth: number;
  /** camera: first person (Mnémo flies in front, on the right) or third person (beside the head) */
  view: MnemoView;
  toggleView: () => void;
  /** bumped when the player asks Mnémo something (E, HUD button, click) */
  talkRequests: number;
  requestTalk: () => void;
  setPhase: (p: MnemoPhase) => void;
  collect: (i: number) => void;
  say: (line: Line, spontaneous?: boolean) => void;
  dismiss: () => void;
  toggleQuiet: () => void;
  setWarmth: (w: number) => void;
}

let nextId = 1;

export const useMnemoStore = create<MnemoState>((set, get) => ({
  phase: FIND_MODE ? "hidden" : "following",
  collected: MEMORY_SPOTS.map(() => false),
  bubble: null,
  quiet: false,
  warmth: 0,
  view: "first",
  toggleView: () => set({ view: get().view === "first" ? "third" : "first" }),
  talkRequests: 0,
  requestTalk: () => set({ talkRequests: get().talkRequests + 1 }),
  setPhase: (phase) => set({ phase }),
  collect: (i) => set({ collected: get().collected.map((c, k) => c || k === i) }),
  say: (line, spontaneous = true) => {
    if (spontaneous && get().quiet) return;
    set({ bubble: { text: line.text, voice: line.voice, id: nextId++, spontaneous } });
  },
  dismiss: () => set({ bubble: null }),
  toggleQuiet: () => set({ quiet: !get().quiet }),
  setWarmth: (warmth) => {
    if (Math.abs(warmth - get().warmth) > 0.02) set({ warmth });
  },
}));

export const progressOf = (collected: boolean[]) => collected.filter(Boolean).length / collected.length;
