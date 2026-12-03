/**
 * The adapter contract. A host implements `MnemoAdapter` in ONE file (the playground's
 * fake store is an example); Mnémo never imports host code.
 * Everything here is read-only except `run`, which is only called after a
 * user click on a bubble action button.
 */
import type { MnemoAdapter, MnemoSnapshot } from './types';

export type { MnemoAction, MnemoAdapter, MnemoSnapshot } from './types';

/** Simple in-memory adapter: used by the playground and the tests. */
export function createMemoryAdapter(initial: MnemoSnapshot, run?: MnemoAdapter['run']) {
  let snap = initial;
  const listeners = new Set<() => void>();
  const adapter: MnemoAdapter & { set(patch: Partial<MnemoSnapshot>): void } = {
    getSnapshot: () => snap,
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    set(patch) {
      snap = { ...snap, ...patch };
      listeners.forEach((l) => l());
    },
  };
  if (run) adapter.run = run;
  return adapter;
}

export const EMPTY_SNAPSHOT: MnemoSnapshot = {
  route: '/',
  act: 'gate',
  scene: 'gate',
  mapView: null,
  transitioning: false,
  detail: 'none',
  filterLabel: null,
  selected: null,
  restored: 0,
  total: 0,
  lastRestoredTitle: null,
  renderMode: 'full',
};
