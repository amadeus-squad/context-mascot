# Integration notes — Mnémo × Humanity Archive

Read-only inspection of the host, done on 2026-12-03. Nothing in the host was modified.

## Which host

| Item | Value |
|---|---|
| Path | `~/ammar/defi` |
| Package name | `humanity-archive-echo` (v0.1.0) |
| What it is | A V3-compatible "shell" of the museum (gate, discovery, revelation, 3 maps, room, book, return, present, text mode) that already ships a mascot, **Écho** (hourglass). |
| Git | **Not a git repository.** |
| Decision | Mnémo **replaces Écho** in the same mount slot. Écho's code stays in the host but is no longer mounted. |

The Mnémo module itself lives in **this repo** (`context-mascot`, branch `feat/mnemo`). The host only receives the mount line and the adapter, after explicit approval.

## Stack actually found (vs. the brief)

| Brief says | Host has | Impact |
|---|---|---|
| React + TS strict + Vite + pnpm | React 19.3, TS 5.9 `strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax`, Vite 8.4, pnpm lockfile (also a stray `package-lock.json`) | Module must compile under the same strict flags. |
| React Router | `react-router-dom` 7.18, `BrowserRouter` (or `HashRouter` when `VITE_ROUTER=hash`) | Adapter receives `navigate`. |
| Zustand | Zustand 5.1 (`useArchiveStore`) | Adapter subscribes read-only. |
| Zod | Zod 4.6 | Reused for `lines.fr.json` validation. |
| Three / R3F | three 0.187, `@react-three/fiber` 9.8 — **no Drei** | Billboard sprite (optional) must use plain R3F. |
| **Framer Motion** | **Not installed** | **Conflict.** Decision: add `motion` (MIT) as a dependency of the Mnémo module only, loaded in Mnémo's lazy chunk. |
| Tailwind + `tokens.css` | **No Tailwind**; plain CSS + `src/styles/tokens.css` | Mnémo uses plain CSS reading `--ha-*` tokens with fallbacks. |
| Howler (optional) | **Not installed** | Voice uses plain `HTMLAudioElement`. |
| Tests | Vitest 5 (jsdom), Testing Library, axe-core; `tests/**/*.test.{ts,tsx}` | Mnémo tests follow the same setup. |

## Store shape (`src/store/archiveStore.ts`)

```ts
phase: 'unknown' | 'discovery' | 'revelation' | 'exploration' | 'returning' | 'present'
scene: 'gate' | 'discovery' | 'map' | 'room' | 'end' | 'list'
transition: { from: Scene; to: Scene } | null
filter: { type: 'year' | 'country' | 'category'; value: string } | null
selectedId: string | null
detailMode: 'none' | 'card' | 'book'
restoredIds: string[]
prefs: { renderMode: 'full' | 'light' | 'text'; lang: 'fr' | 'ar' | 'en' }
webgl: boolean
```

Contracts: `enterGate`, `revealFuture`, `openArchive`, `skipToExploration`, `setFilter`, `selectAchievement`, `openBook`, `closeDetail`, `restoreMemory`, `returnToPresent`, `finishReturn`, `setRenderMode`, `setLang`, `setScene`, `endTransition`, `replayJourney`, `resetJourney`.

Custom DOM events: `archive:replay`, `archive:reset` (on `window`).

Brief → host mapping of acts:

| Brief act | Host |
|---|---|
| Unknown (gate) | `phase: 'unknown'`, `scene: 'gate'`, route `/` |
| Discovery | `phase: 'discovery'`, route `/discovery` |
| Revelation (2046) | `phase: 'revelation'` |
| Archive | `phase: 'exploration'`, routes `/carte/*`, `/salle/*` |
| Restoration (memory %) | not a phase: `restoredIds.length / achievements.length` |
| Return | `phase: 'returning'`, route `/fin` |
| Present | `phase: 'present'` |

## Routes (`src/app/App.tsx`, `src/app/routes.ts`)

`/`, `/discovery`, `/carte` → `/carte/categorie`, `/carte/:view` (`annee` | `pays` | `categorie`), `/salle/:filtre/:valeur`, `/fin`, `/liste`, `*` → `/`.

Route segment ↔ filter: `annee` ↔ `year`, `pays` ↔ `country`, `categorie` ↔ `category`.

## Render-mode flag

- Store: `prefs.renderMode` (`full` | `light` | `text`). No WebGL forces `text`.
- DOM: `App.tsx` sets `document.documentElement.dataset.motion` to `'none'` (reduced motion **or** text mode), `'light'` or `'full'`; also `dataset.phase`.
- Reduced motion is also read live from `matchMedia('(prefers-reduced-motion: reduce)')`.

Mnémo mapping:

| Host | Mnémo render |
|---|---|
| `full` | layered rig + Motion + particles |
| `light` | the six state images only, no `filter`/blur, no particles |
| `text` or reduced motion | static state images, instant fades |

## Tokens and fonts (`src/styles/tokens.css`)

Colours: `--ha-bg #05070f`, `--ha-bg-2 #0b1030`, `--ha-surface`, `--ha-surface-2`, `--ha-surface-solid`, `--ha-line`, `--ha-text #eef2ff`, `--ha-text-muted #a9b3d8`, **`--ha-accent #7fe7ff`** (matches Mnémo's cyan), `--ha-accent-ink`, `--ha-violet`, `--ha-warm`, `--ha-danger`.
Shape/space: `--ha-radius 16px`, `--ha-radius-sm 10px`, `--ha-space`, `--ha-hud-h 60px`.
Fonts: system stacks only (`--ha-font`, `--ha-font-display`). No web fonts to load.

## Existing mascot slot (Écho)

- Mounted in `Shell` (`src/app/App.tsx`): `const Companion = lazy(() => import('../companion/Companion'))`, rendered only after `requestIdleCallback` → `<Companion host={host} />`.
- Adapter: `src/app/companionHost.ts` → `createArchiveHost(navigate)` returns `{ getSnapshot, subscribe, run(action) }` (actions: `skipIntro`, `openBook`, `restore`, `goToExhibit`, `setFilter`, `setRenderMode`, `returnToPresent`, `next`).
- Highlight targets already in the host markup: `data-echo-target="explore" | "map-tabs" | "room-nav" | "room-next" | "read-more" | "mode-switch" | "return-btn" | "echo-toggle"`. Mnémo's `point` state reuses these selectors (read-only, no markup change).
- Budget script `scripts/check-budget.mjs`: initial JS ≤ 400 KB gzip (≈125 KB today); reports a chunk matching `/Companion/`.

## Data

`src/data/achievements.json`: **6 demo exhibits** (team target 24–36). Progress total is read from the adapter, never hard-coded.

## Conflicts with the brief and proposed smallest fix

| # | Conflict | Smallest fix |
|---|---|---|
| 1 | No Framer Motion in host | Add `motion` to the module; it lands only in Mnémo's lazy chunk. ✅ approved |
| 2 | Host is not a git repo | Module + history live in `context-mascot`. For step 6, propose `git init` in the host (or a backup copy) before applying the diff. |
| 3 | Host already has a mascot (Écho) | Swap the lazy import + adapter in the same slot. ✅ approved |
| 4 | Host supports FR/AR/EN; Mnémo is French-only | Mnémo speaks French in every locale; bubble gets `lang="fr"` so screen readers pronounce it correctly. |
| 5 | No Tailwind / Drei / Howler | Plain CSS with `--ha-*` tokens, plain R3F, `HTMLAudioElement`. |
| 6 | Sprites not provided separately | Cut from `~/Downloads/mnemo-ui-states.png` (≈480 px per pose) + rembg. ✅ approved |
| 7 | Brief mentions "3D sphere room" and "3D flip book" | Host room is a particle layout and the book is DOM (`src/ui/detail/Book.tsx`). Rule "never interrupt the 3D flip" → stay silent while `detailMode === 'book'` or `transition !== null`. |
| 8 | Host has `?` key for Écho | Mnémo uses `M` (mute) and `Esc` (close); check `M` does not clash with any host shortcut at step 6. |
| 9 | `git` user identity not configured in `context-mascot` | You set `git config user.name/email` before the first commit (I won't guess it). |
