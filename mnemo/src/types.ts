/** Public types shared by every part of Mnémo. No host knowledge here. */

export type Pose = 'idle' | 'talk' | 'think' | 'point' | 'happy' | 'sleep';
export const POSES: readonly Pose[] = ['idle', 'talk', 'think', 'point', 'happy', 'sleep'];

/** Where the visitor is in the story (host phases are mapped onto these by the adapter). */
export type Act = 'gate' | 'discovery' | 'revelation' | 'archive' | 'return' | 'present';
export type Scene = 'gate' | 'discovery' | 'map' | 'room' | 'end' | 'list';
export type MapView = 'annee' | 'pays' | 'categorie';
export type RenderMode = 'full' | 'light' | 'text';

/** Read-only picture of the host, produced by the adapter. Must be referentially stable between changes. */
export interface MnemoSnapshot {
  route: string;
  act: Act;
  scene: Scene;
  mapView: MapView | null;
  transitioning: boolean;
  detail: 'none' | 'card' | 'book';
  /** Human label of the current room filter, e.g. « Santé » or « 2012 ». */
  filterLabel: string | null;
  selected: { id: string; title: string } | null;
  restored: number;
  total: number;
  /** Title of the most recently restored memory, if known. */
  lastRestoredTitle: string | null;
  renderMode: RenderMode;
}

/** Actions Mnémo can ask the host to perform (only from a user click on a bubble button). */
export type MnemoAction =
  | { type: 'navigate'; to: string }
  | { type: 'openBook' }
  | { type: 'next' }
  | { type: 'returnToPresent' }
  | { type: 'setRenderMode'; mode: RenderMode };

export interface MnemoAdapter {
  getSnapshot(): MnemoSnapshot;
  subscribe(listener: () => void): () => void;
  /** Optional: perform a host action. Without it, action buttons are hidden. */
  run?(action: MnemoAction): void;
  /** Optional: the host asks Mnémo to come forward (e.g. a toolbar button). Returns an unsubscribe. */
  onSummon?(listener: () => void): () => void;
}

export type Mode = 'on' | 'quiet' | 'off';
