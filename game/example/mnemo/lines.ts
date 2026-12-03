/**
 * Everything Cosette says (French, ≤ 140 characters, no jargon). Texts live in `lines.fr.json`
 * (also read by scripts/build-voice-qwen.py to record the voice); each line comes with its voice clips.
 */
import data from "./lines.fr.json";
import parts from "./voice-parts.json";

export interface Line {
  text: string;
  /** voice clip ids, played in a row (`/mnemo/voice/<id>.ogg`); null = text only */
  voice: string[] | null;
}

type StaticKey = keyof typeof data.static;
export type PlaceKey = keyof typeof data.places;
export type BarkKey = keyof typeof data.barks;
type TemplateKey = keyof typeof data.templates;

const line = (k: StaticKey): Line => ({ text: data.static[k], voice: [k] });

/** Numbers are recorded 0..100, then by tens up to 200: distances over 100 m are rounded to 10 m. */
export const roundMeters = (m: number) => (m > 100 ? Math.round(m / 10) * 10 : Math.round(m));
const numberClip = (n: number) => (parts.numbers.includes(n) ? `n.${n}` : null);

function fromTemplate(k: TemplateKey, vars: Record<string, number>): Line {
  const text = data.templates[k].replace(/\{(\w+)\}/g, (_, v: string) => String(vars[v] ?? ""));
  const voice: string[] = [];
  for (const piece of parts.lines[k]) {
    const id = "t" in piece ? piece.t : numberClip(vars[piece.v] ?? -1);
    if (!id) return { text, voice: null }; // value not recorded: text only, never another voice
    voice.push(id);
  }
  return { text, voice };
}

const lastBark: Partial<Record<BarkKey, number>> = {};

export const LINES = {
  ...(Object.fromEntries(Object.keys(data.static).map((k) => [k, line(k as StaticKey)])) as Record<StaticKey, Line>),
  /** reaction to a place of the map, or to a memory nearby */
  place: (k: PlaceKey): Line => ({ text: data.places[k], voice: [`place.${k}`] }),
  /** a quick reaction (jump, landing, speed) or a bit of small talk: a random variant, never twice in a row */
  bark: (k: BarkKey): Line => {
    const all = data.barks[k];
    let i = Math.floor(Math.random() * all.length);
    if (all.length > 1 && i === lastBark[k]) i = (i + 1) % all.length;
    lastBark[k] = i;
    return { text: all[i]!, voice: [`bark.${k}.${i}`] };
  },
  got: (n: number, total: number) => fromTemplate("got", { n, total }),
  nearest: (left: number, meters: number) =>
    left === 1 ? fromTemplate("nearestOne", { m: roundMeters(meters) }) : fromTemplate("nearestMany", { left, m: roundMeters(meters) }),
};
