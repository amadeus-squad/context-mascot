/**
 * Which voice to play for a line, frozen when the bubble is shown.
 * - a static line plays its own clip (key = line id)
 * - a line with {placeholders} chains pre-recorded parts: fixed chunks + one clip per value
 *   (key = `parts:` + part ids joined by `|`). The map comes from scripts/build-voice-qwen.py.
 *   A value that was not recorded (unknown title, number above the range) leaves the line unvoiced:
 *   the text still shows and the mouth loops, rather than mixing voices.
 */
import { fillVars, isStatic, type Line } from '../content';
import type { MnemoSnapshot } from '../types';

export interface PartsMap {
  /** per line: fixed chunk ids (`t`) and placeholder names (`v`), in reading order */
  lines: Record<string, Array<{ t: string } | { v: string }>>;
  /** per placeholder: recorded value -> part id */
  values: Record<string, Record<string, string>>;
  /** numbers 0..maxNumber are recorded as `n.<number>` */
  maxNumber: number;
}

const NUMBER_VARS = new Set(['restored', 'total', 'percent']);
export const PARTS_PREFIX = 'parts:';

// optional: absent until the voice has been generated
const found = import.meta.glob('../../assets/voice-parts.json', { eager: true, import: 'default' });
const MAP = (Object.values(found)[0] as PartsMap | undefined) ?? null;

function partFor(name: string, value: string, map: PartsMap): string | null {
  if (NUMBER_VARS.has(name)) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= map.maxNumber ? `n.${n}` : null;
  }
  return map.values[name]?.[value] ?? null;
}

export function voiceKey(line: Line, snap: MnemoSnapshot, map: PartsMap | null = MAP): string | null {
  if (isStatic(line)) return line.id;
  const seq = map?.lines[line.id];
  if (!map || !seq) return null;
  const vars = fillVars(snap);
  const ids: string[] = [];
  for (const piece of seq) {
    if ('t' in piece) {
      ids.push(piece.t);
      continue;
    }
    const value = vars[piece.v] ?? '';
    if (value === '') continue; // an empty value is not spoken (e.g. no map view)
    const id = partFor(piece.v, value, map);
    if (!id) return null;
    ids.push(id);
  }
  return PARTS_PREFIX + ids.join('|');
}
