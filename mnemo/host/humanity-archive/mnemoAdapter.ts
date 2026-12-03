import type { NavigateFunction } from 'react-router-dom';
import { achievements, getAchievement, selectByFilter, type Category, type Filter } from '../data';
import type { Act, MapView, MnemoAdapter, MnemoSnapshot } from '../mnemo/src/types';
import { useArchiveStore, type ArchiveState, type Phase } from '../store/archiveStore';

/**
 * The only file that connects Mnémo to Humanity Archive.
 * Read-only: it maps the shared Zustand store (section 05) to a MnemoSnapshot.
 * `run` is called only after a click on a Mnémo bubble button, and uses the official contracts.
 */
const ACT: Record<Phase, Act> = {
  unknown: 'gate',
  discovery: 'discovery',
  revelation: 'revelation',
  exploration: 'archive',
  returning: 'return',
  present: 'present',
};

const CATEGORY_FR: Record<Category, string> = {
  health: 'Santé',
  'energy-climate': 'Énergie et climat',
  space: 'Espace',
  'digital-ai': 'Numérique et IA',
  transport: 'Transport',
  'environment-food': 'Environnement et alimentation',
  'society-education': 'Société et éducation',
  'materials-robotics': 'Matériaux et robotique',
};

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(['fr'], { type: 'region' });
  } catch {
    return null;
  }
})();

function filterLabel(f: Filter | null): string | null {
  if (!f) return null;
  if (f.type === 'category') return CATEGORY_FR[f.value as Category] ?? f.value;
  if (f.type === 'country') return regionNames?.of(f.value) ?? f.value;
  return f.value;
}

/** Current route, for BrowserRouter and HashRouter alike. */
function currentRoute(): string {
  const { hash, pathname } = window.location;
  return hash.startsWith('#/') ? hash.slice(1).split('?')[0] ?? '/' : pathname;
}

export function createMnemoAdapter(navigate: NavigateFunction): MnemoAdapter {
  let cache: { state: ArchiveState; route: string; snap: MnemoSnapshot } | null = null;

  const getSnapshot = (): MnemoSnapshot => {
    const s = useArchiveStore.getState();
    const route = currentRoute();
    if (cache && cache.state === s && cache.route === route) return cache.snap;
    const view = /^\/carte\/(annee|pays|categorie)/.exec(route)?.[1] as MapView | undefined;
    const selected = getAchievement(s.selectedId);
    const last = getAchievement(s.restoredIds[s.restoredIds.length - 1]);
    const snap: MnemoSnapshot = {
      route,
      act: ACT[s.phase],
      scene: s.scene,
      mapView: view ?? null,
      transitioning: s.transition !== null,
      detail: s.detailMode,
      filterLabel: filterLabel(s.filter),
      selected: selected ? { id: selected.id, title: selected.title } : null,
      restored: s.restoredIds.length,
      total: achievements.length,
      lastRestoredTitle: last?.title ?? null,
      renderMode: s.prefs.renderMode,
    };
    cache = { state: s, route, snap };
    return snap;
  };

  return {
    getSnapshot,
    subscribe: (listener) => useArchiveStore.subscribe(listener),
    run: (action) => {
      const store = useArchiveStore.getState();
      switch (action.type) {
        case 'navigate':
          navigate(action.to);
          break;
        case 'openBook':
          if (store.selectedId) store.openBook(store.selectedId);
          break;
        case 'next': {
          const ids = store.scene === 'room' && store.filter ? selectByFilter(store.filter).map((a) => a.id) : [];
          if (ids.length === 0) break;
          const i = store.selectedId ? ids.indexOf(store.selectedId) : -1;
          store.selectAchievement(ids[(i + 1) % ids.length] ?? null);
          break;
        }
        case 'returnToPresent':
          store.returnToPresent();
          navigate('/fin');
          break;
        case 'setRenderMode':
          store.setRenderMode(action.mode);
          break;
      }
    },
    // the HUD button (and its Shift+/ shortcut) used to summon Écho: it now summons Mnémo
    onSummon: (listener) => {
      const onKey = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement | null;
        if (e.key !== '?' || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '')) return;
        listener();
      };
      window.addEventListener('echo:summon', listener);
      window.addEventListener('keydown', onKey);
      return () => {
        window.removeEventListener('echo:summon', listener);
        window.removeEventListener('keydown', onKey);
      };
    },
  };
}
