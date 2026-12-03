# CC-01 — `Mnemo.tsx` is a God Component

- **Finding ID:** CC-01
- **Severity:** High
- **Priority:** P3 (largest change; implement after the smaller, test-covered fixes)
- **Affected files:** `mnemo/src/Mnemo.tsx` (component `Mnemo`, roughly lines 47–357)
- **Related:** `mnemo/src/rig/hooks.ts`, `mnemo/src/voice/useVoice.ts`

## Current problem

The `Mnemo` component is a single function of roughly 310 lines that owns at least ten distinct
responsibilities:

- media-query subscription (`useMedia`, lines 35–42);
- preference loading and persistence (lines 49, 66–77);
- machine initialization and dispatch (line 50);
- context tracking across snapshots (lines 80–112);
- global user-input listeners (lines 115–134);
- low-FPS probing (lines 137–152);
- a 500 ms rules/clock interval (lines 175–191);
- voice wiring (lines 194–195);
- auto-dismiss timing (lines 198–203);
- the `say` demo control (lines 214–221);
- keyboard shortcuts (lines 254–273);
- outside-click handling (lines 276–285);
- derived render values (lines 288–300);
- the entire JSX tree and portal (lines 302–356).

Each block is individually readable, but the component has no enforced boundaries. Effect
dependency arrays have already grown wide (for example `[busy, m, context, makeBubble, forcePose]`
at line 191), and several effects read the whole machine state, which makes re-render behavior hard
to reason about and easy to regress.

## Relevant principle

- **Single Responsibility Principle (SRP):** a module/component should have one reason to change.
  Here, changes to persistence, timing, input handling, performance probing, and layout all edit the
  same function.
- **Cohesion:** individual blocks are cohesive, but they are unrelated to each other, so the file
  has low overall cohesion.
- **Small, focused functions:** the review guideline asks for small, cohesive units and one clear
  responsibility per module/component.

## Why it matters

- **Change amplification:** a timing tweak, a new shortcut, or a persistence change all touch the
  same file, increasing merge conflicts and regression risk.
- **Testability:** only the rendered component is testable end-to-end; the individual behaviors
  cannot be unit-tested in isolation.
- **Cognitive load:** a new contributor must hold the entire orchestration in working memory to
  understand one behavior.
- **Effect dependencies:** combining many effects in one component encourages oversized dependency
  arrays and stale-closure workarounds.

## Recommended solution

Extract cohesive custom hooks, leaving `Mnemo` as wiring plus JSX:

| Proposed hook | Responsibility | Source lines |
| --- | --- | --- |
| `usePrefs` | load/persist preferences (see CC-02) | 49, 66–77 |
| `useContextTracker(snap)` | scene/route/detail/signals history | 80–112 |
| `useUserActivity()` | global input listeners, `lastInput` | 115–134 |
| `useLowFpsProbe(render)` | FPS probe | 137–152 |
| `useSpontaneousRules(...)` | 500 ms clock + rule selection | 154–191 |
| `useAutoDismiss(bubble, hold, speaking)` | auto-hide timer | 198–203 |
| `useMnemoKeyboard(m, dispatch)` | M / Escape shortcuts | 254–273 |
| `useOutsideClick(rootRef, open, dispatch)` | close menu/settings | 276–285 |
| `useDerivedRender(...)` | pose/view/mouth/label derivation | 288–300 |

Guidelines for the extraction:

1. Move one concern at a time, keeping tests green after each step.
2. Keep hooks in `mnemo/src/` (for example a `hooks/` subfolder) and export only what is needed.
3. Preserve the existing public surface: `MnemoProps` and the default export must not change.
4. Keep the pure logic in `machine.ts`/`rules.ts`; hooks should orchestrate, not re-implement rules.
5. Watch dependency arrays during extraction — pass the minimal reactive inputs each hook needs.

## Potential risks

- **Behavior drift in effects:** extraction can subtly change when effects run. Capture current
  behavior with component tests before moving code.
- **Ref/closure semantics:** `track.current` is intentionally mutable and read from intervals and
  handlers. Preserve the ref-based (non-reactive) behavior when moving it.
- **Over-fragmentation:** do not split into hooks so small they add indirection without value.
- **Public API:** moving files must not break `mnemo/src/index.ts` exports.

## Suggested tests

- Snapshot/behavior tests already exist for the rendered component
  (`mnemo/tests/Mnemo.test.tsx`): keep them green after each extraction.
- Add focused tests per hook where practical:
  - `useContextTracker`: route change appends history; detail `book → other` sets `bookClosed`;
    a restored increment sets `restored` and crossed milestones.
  - `useAutoDismiss`: fires `DISMISS` after the computed delay; pauses while `hold` or speaking.
  - `useOutsideClick`: closes menu/settings on outside pointerdown; ignores inside clicks.
  - `useLowFpsProbe`: sets `lowFps` when measured FPS is below threshold.
- Run `pnpm typecheck` and `pnpm test` in `mnemo/` after each step.
