/**
 * Asset lookup. Built by `scripts/build-assets.py` into `assets/` + `manifest.json`.
 * URLs come from Vite's import.meta.glob (strings only: nothing is downloaded until used).
 */
import manifest from '../assets/manifest.json';
import type { Pose } from './types';
import { PARTS_PREFIX } from './voice/parts';

const urls = import.meta.glob('../assets/**/*.{webp,svg,webm,ogg}', {
  eager: true,
  query: '?url&no-inline', // separate files: a base64 copy of each density would bloat the JS
  import: 'default',
}) as Record<string, string>;

const lipsync = import.meta.glob('../assets/{voice,voice-qwen}/**/*.json', { import: 'default' }) as Record<
  string,
  () => Promise<LipSync>
>;

export interface LipSync {
  /** frames per second of `v` */
  fps: number;
  /** one viseme per frame: 0 closed, 1 small, 2 open, 3 wide */
  v: string;
}

export const url = (rel: string): string => urls[`../assets/${rel}`] ?? '';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  src1x: string;
  src2x: string;
}

export const CANVAS = manifest.canvas as { w: number; h: number };
export const STATE_IMG = manifest.states as unknown as Record<Pose, Box & { core: [number, number] }>;
export const LAYERS = manifest.layers as unknown as Record<string, Box & { z: number }>;
export const RIG = manifest.rig as unknown as {
  canvas: [number, number];
  blend: Record<string, string>;
  pivots: Record<string, [number, number]>;
  eyes: Record<'left' | 'right', { cx: number; cy: number; rx: number; ry: number }>;
  core: { cx: number; cy: number; orbR: number; ringR: number };
};
export const SVG = manifest.svg as Record<string, { src: string }>;
export const FX = (manifest as { fx?: Record<string, { src: string; frames?: number; fps?: number; size?: number }> }).fx ?? {};

export const srcSet = (b: Box) => `${url(b.src1x)} 1x, ${url(b.src2x)} 2x`;

/** one audio file and the lip-sync measured on it */
export interface VoiceSegment {
  src: string;
  sync: () => Promise<LipSync | null>;
}
/** a way to say a line: one segment, or several chained (parts of a line with values) */
export interface VoiceClip {
  segments: VoiceSegment[];
}

let oggOpus: boolean | undefined;
/** Ogg/Opus support (Safari < 17 lacks it); asked once */
const playsOgg = () =>
  (oggOpus ??= typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs=opus') !== '');

const segment = (path: string, ext: string): VoiceSegment | null => {
  const src = urls[`../assets/${path}.${ext}`];
  const load = lipsync[`../assets/${path}.json`];
  return src ? { src, sync: () => (load ? load() : Promise.resolve(null)) } : null;
};

/**
 * Voice clips for a voice key (see voice/parts.ts), best first:
 * - `parts:a|b|c`: the Qwen3-TTS parts chained (all of them must exist)
 * - a line id: the Qwen3-TTS clip (Ogg/Opus), then Piper (WebM/Opus) as the fallback when the
 *   Qwen clip is missing, unsupported or fails to load
 */
export function voiceClips(key: string): VoiceClip[] {
  if (key.startsWith(PARTS_PREFIX)) {
    if (!playsOgg()) return [];
    const segs = key.slice(PARTS_PREFIX.length).split('|').map((id) => segment(`voice-qwen/parts/${id}`, 'ogg'));
    return segs.every((s) => s !== null) ? [{ segments: segs as VoiceSegment[] }] : [];
  }
  const qwen = playsOgg() ? segment(`voice-qwen/${key}`, 'ogg') : null;
  return [qwen, segment(`voice/${key}`, 'webm')].filter((s): s is VoiceSegment => s !== null).map((s) => ({ segments: [s] }));
}
