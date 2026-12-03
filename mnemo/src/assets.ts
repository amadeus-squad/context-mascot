/**
 * Asset lookup. Built by `scripts/build-assets.py` into `assets/` + `manifest.json`.
 * URLs come from Vite's import.meta.glob (strings only: nothing is downloaded until used).
 */
import manifest from '../assets/manifest.json';
import type { Pose } from './types';

const urls = import.meta.glob('../assets/**/*.{webp,svg,webm}', {
  eager: true,
  query: '?url&no-inline', // separate files: a base64 copy of each density would bloat the JS
  import: 'default',
}) as Record<string, string>;

const lipsync = import.meta.glob('../assets/voice/*.json', { import: 'default' }) as Record<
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

export const hasVoice = (lineId: string) => `../assets/voice/${lineId}.webm` in urls;
export const voiceUrl = (lineId: string) => urls[`../assets/voice/${lineId}.webm`] ?? null;
export async function loadLipSync(lineId: string): Promise<LipSync | null> {
  const load = lipsync[`../assets/voice/${lineId}.json`];
  return load ? load() : null;
}
