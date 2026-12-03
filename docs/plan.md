# Mnémo — build plan

Module repo: `context-mascot` (branch `feat/mnemo`). Host: `~/ammar/defi`. Each step ends at a checkpoint ⏸ and waits for "OK".

## Layout in this repo

```
mnemo/
  package.json          @archive/mnemo (peer deps: react, react-dom, zod; dep: motion)
  assets/               layered webp, sprite sheets, voice (opus), lipsync json, manifest.json
  content/              lines.fr.json, rules.json
  src/
    Mnemo.tsx           <Mnemo adapter={...} />
    adapter.ts          MnemoAdapter interface (the host implements it)
    machine.ts          pure reducer (idle/talk/think/point/happy/sleep × docked/expanded)
    rules.ts            trigger, once, cooldown, priority
    rig/  voice/  ui/  prefs.ts
  playground/           standalone Vite page with a fake store
  tests/
  CREDITS.md
scripts/build-assets.py
art-src/                .kra / .xcf / .svg / .sifz / .blend sources
docs/
```

Host-side adapter (`archiveAdapter.ts`) is written here first and copied into the host only at step 6.

## Steps

| # | Step | Tools | Output | ⏸ |
|---|---|---|---|---|
| 1 | Read and plan | — | `docs/integration-notes.md`, `docs/plan.md` | ⏸ now |
| 2 | Assets | rembg (venv), Krita/GIMP (layer split + hidden-area paint), Inkscape (ring, eye glow, 4 mouths as SVG), ImageMagick, `scripts/build-assets.py` | layers PNG/webp @1x/@2x, `manifest.json`, contact sheet, original-vs-rig side-by-side | ⏸ |
| 3 | Rig + motion in playground | Motion, Synfig (hem/feather sway, kept only if better than transforms), Blender (memory-dust + halo webp), Playwright + ffmpeg | playground with state switcher, memory-% slider, reduced/light toggles; short MP4/GIF | ⏸ |
| 4 | Behaviour | Zod, Vitest | `machine.ts`, `rules.ts`, `prefs.ts`, 40–60 French lines, bubble, controls, menu; unit tests | ⏸ |
| 5 | Voice | Piper `fr_FR-siwis-medium`, ffmpeg (opus 24 kbps mono), Python (amplitude json) | one opus + lip-sync json per line; 3 samples playable | ⏸ |
| 6 | Integration | — | exact diff for the host (lazy mount + adapter) shown first; applied only after OK; host `pnpm build`, `pnpm test`, Playwright smoke `/` → `/discovery` → map → room → `/fin` (on, muted, reduced) | ⏸ |
| 7 | Polish | Lighthouse, `check:budget` | bundle + asset weights, a11y score, French wording pass | ⏸ |
| 8 | Demo video | Playwright capture, Kdenlive | 60–90 s MP4 with French subtitles in `~/mnemo-studio/video/` | ⏸ |

## Budgets

- ≤ ~250 KB assets before first interaction (state images in webp ≈ 15–25 KB each; layers lazy after first paint).
- Voice lazy-loaded per line, off by default.
- Mnémo JS (incl. `motion`) in its own lazy chunk, mounted after `requestIdleCallback` like Écho today.
- 60 fps: transform/opacity only; no layout-affecting animation; overlay `pointer-events: none` except Mnémo's own box.

## Behaviour summary

- Modes: **Actif**, **Discret** (only on click), **Muet** (docked sleeping icon), **Snooze** 15 min. Saved in `localStorage['mnemo.prefs']`.
- Max 1 spontaneous message / 45 s; every rule once per session or with cooldown; silent during transitions and while the book is open; user actions always win.
- Bubble controls: `OK`, `Plus tard`, `🔕`. Keys: `M` mute, `Esc` close. Click menu: « Où suis-je ? », « Que faire ici ? », « Ma progression », « Qui es-tu ? ».
- A11y: `aria-live="polite"`, keyboard reachable, never steals focus, WCAG AA, Mnémo is a `<button>` with a French `aria-label`.

## Commits

Small commits on `feat/mnemo`. No push, no merge without asking. No AI/assistant attribution in commits.
