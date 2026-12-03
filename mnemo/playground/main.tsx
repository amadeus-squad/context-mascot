/** Playground: a fake Humanity Archive store to demo every state, mode and rule of Mnémo. */
import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';
import { LINES } from '../src/content';
import { Mnemo } from '../src/Mnemo';
import type { RenderKind } from '../src/rig/Rig';
import { PREFS_KEY } from '../src/prefs';
import { POSES, type MnemoAction, type MnemoSnapshot, type Pose } from '../src/types';

const TOTAL = 12;
const TITLES = ['CRISPR-Cas9', 'Le télescope James Webb', 'Le vaccin à ARN messager', 'La fusion à ITER', 'Le Web ouvert'];

type Place = { label: string; patch: Partial<MnemoSnapshot> };
const PLACES: Place[] = [
  { label: 'Porte', patch: { route: '/', act: 'gate', scene: 'gate', mapView: null, detail: 'none', filterLabel: null, selected: null } },
  { label: 'Découverte', patch: { route: '/discovery', act: 'discovery', scene: 'discovery', mapView: null, detail: 'none' } },
  { label: 'Révélation', patch: { route: '/discovery', act: 'revelation', scene: 'discovery', detail: 'none' } },
  { label: 'Carte · année', patch: { route: '/carte/annee', act: 'archive', scene: 'map', mapView: 'annee', detail: 'none' } },
  { label: 'Carte · pays', patch: { route: '/carte/pays', act: 'archive', scene: 'map', mapView: 'pays', detail: 'none' } },
  { label: 'Carte · catégorie', patch: { route: '/carte/categorie', act: 'archive', scene: 'map', mapView: 'categorie', detail: 'none' } },
  { label: 'Salle « Santé »', patch: { route: '/salle/categorie/health', act: 'archive', scene: 'room', filterLabel: 'Santé', detail: 'none', selected: null } },
  { label: 'Fiche ouverte', patch: { act: 'archive', scene: 'room', filterLabel: 'Santé', detail: 'card', selected: { id: 'crispr', title: 'CRISPR-Cas9' } } },
  { label: 'Livre ouvert', patch: { act: 'archive', scene: 'room', detail: 'book', selected: { id: 'crispr', title: 'CRISPR-Cas9' } } },
  { label: 'Liste', patch: { route: '/liste', act: 'archive', scene: 'list', detail: 'none' } },
  { label: 'Retour', patch: { route: '/fin', act: 'return', scene: 'end', detail: 'none' } },
  { label: 'Présent', patch: { route: '/fin', act: 'present', scene: 'end', detail: 'none' } },
];

function App() {
  const [log, setLog] = useState<string[]>([]);
  const adapter = useMemo(() => createMemoryAdapter(
    { ...EMPTY_SNAPSHOT, total: TOTAL },
    (a: MnemoAction) => setLog((l) => [`run ${JSON.stringify(a)}`, ...l].slice(0, 20)),
  ), []);
  const [snap, setSnap] = useState<MnemoSnapshot>(adapter.getSnapshot());
  const [pose, setPose] = useState<Pose | undefined>();
  const [render, setRender] = useState<RenderKind | undefined>();
  const [say, setSay] = useState<{ lineId: string; nonce: number } | null>(null);
  const [lineId, setLineId] = useState(LINES[0]!.id);
  const [key, setKey] = useState(0);

  const patch = (p: Partial<MnemoSnapshot>) => {
    adapter.set(p);
    setSnap(adapter.getSnapshot());
  };
  const restore = () => {
    const n = Math.min(TOTAL, snap.restored + 1);
    patch({ restored: n, lastRestoredTitle: TITLES[n % TITLES.length]! });
  };
  const sayLine = (id: string) => setSay({ lineId: id, nonce: Date.now() });

  return (
    <div className="pg">
      <aside>
        <h1>Mnémo · terrain de jeu</h1>
        <p className="lead">Faux musée : changez de lieu, forcez une pose, faites varier la mémoire, testez les modes.</p>

        <section className="panel" aria-labelledby="h-pose">
          <h2 id="h-pose">Pose</h2>
          <div className="row">
            <button aria-pressed={pose === undefined} onClick={() => setPose(undefined)}>Auto</button>
            {POSES.map((p) => <button key={p} aria-pressed={pose === p} onClick={() => setPose(p)}>{p}</button>)}
          </div>
        </section>

        <section className="panel" aria-labelledby="h-mem">
          <h2 id="h-mem">Mémoire restaurée</h2>
          <label htmlFor="mem">{snap.restored} / {TOTAL} ({Math.round((snap.restored / TOTAL) * 100)} %)</label>
          <input id="mem" type="range" min={0} max={TOTAL} value={snap.restored}
            onChange={(e) => patch({ restored: Number(e.target.value) })} />
          <div className="row">
            <button onClick={restore}>Restaurer un souvenir</button>
            <button onClick={() => patch({ restored: 0 })}>Tout oublier</button>
          </div>
        </section>

        <section className="panel" aria-labelledby="h-render">
          <h2 id="h-render">Rendu</h2>
          <div className="row">
            <button aria-pressed={render === undefined} onClick={() => setRender(undefined)}>Auto</button>
            <button aria-pressed={render === 'rig'} onClick={() => setRender('rig')}>Complet (rig)</button>
            <button aria-pressed={render === 'images'} onClick={() => setRender('images')}>Léger</button>
            <button aria-pressed={render === 'static'} onClick={() => setRender('static')}>Mouvement réduit</button>
          </div>
          <div className="row">
            <label><input type="checkbox" checked={snap.transitioning} onChange={(e) => patch({ transitioning: e.target.checked })} /> transition en cours</label>
          </div>
        </section>

        <section className="panel" aria-labelledby="h-place">
          <h2 id="h-place">Lieu</h2>
          <div className="row">
            {PLACES.map((p) => <button key={p.label} onClick={() => patch(p.patch)}>{p.label}</button>)}
          </div>
          <p className="log">{snap.route} · acte {snap.act} · scène {snap.scene} · détail {snap.detail}</p>
        </section>

        <section className="panel" aria-labelledby="h-say">
          <h2 id="h-say">Dire une réplique</h2>
          <div className="row">
            <select aria-label="Réplique" value={lineId} onChange={(e) => setLineId(e.target.value)}>
              {LINES.map((l) => <option key={l.id} value={l.id}>{l.id}</option>)}
            </select>
            <button onClick={() => sayLine(lineId)}>Dire</button>
          </div>
          <div className="row" id="voice-samples">
            <button onClick={() => sayLine('gate-welcome')}>Échantillon 1</button>
            <button onClick={() => sayLine('restore-50')}>Échantillon 2</button>
            <button onClick={() => sayLine('who-1')}>Échantillon 3</button>
          </div>
          <div className="row">
            <button onClick={() => { localStorage.removeItem(PREFS_KEY); setKey((k) => k + 1); }}>Réinitialiser Mnémo</button>
          </div>
        </section>
        <div className="log" aria-label="Actions demandées à l'hôte">{log.join('\n')}</div>
      </aside>

      <main className="stage">
        <div className="fake-ui">
          <button data-echo-target="explore">Explorer</button>
          <div data-echo-target="map-tabs" className="row" style={{ margin: 0 }}>
            <button>Année</button><button>Pays</button><button>Catégorie</button>
          </div>
          <button data-echo-target="mode-switch">Mode : complet</button>
        </div>
        <div className="fake-card">
          <h3>{snap.selected?.title ?? 'CRISPR-Cas9'}</h3>
          <p>Une enzyme bactérienne devient un outil capable de couper l'ADN à un endroit précis.</p>
          <div className="row">
            <button data-echo-target="read-more">Lire le livre</button>
            <button data-echo-target="room-nav">← Salles →</button>
            <button data-echo-target="room-next">Suivant</button>
          </div>
        </div>
      </main>

      <Mnemo key={key} adapter={adapter} forcePose={pose} forceRender={render} say={say} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
