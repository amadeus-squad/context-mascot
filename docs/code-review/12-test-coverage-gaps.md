# Test Coverage Gaps

- **Finding ID:** CR-12 (coverage gap; not a runtime defect)
- **Severity:** — (meta-finding)
- **Affected files:** `mnemo/tests/**`
- **Revision:** `f555e1b` (line numbers approximate)
- **Status:** Documentation only. **No tests were executed** for this review (see limitations).

## Purpose

This file records the missing regression tests identified alongside findings CR-01 through CR-11. It does not add findings of its own; it maps each gap to the finding it would protect.

## 1. Current coverage (what exists)

The repository has five automated test files:

| File | Coverage |
| --- | --- |
| `mnemo/tests/content.test.ts` | Line count and length, rule-to-condition wiring, menu answers per scene, `fill` placeholders/length, presence of `targetSelector` on `point` lines. |
| `mnemo/tests/machine.test.ts` | Initial pose/view, `SAY`/`DISMISS`, quiet mode, off mode, mute toggle, snooze expiry, happy override, menu/settings exclusivity. |
| `mnemo/tests/rules.test.ts` | Gate welcome, once rules, global 45 s gap, silence conditions, milestone priority/consumption, cooldowns, "Plus tard", idle help, rotation, crossed milestones, back-and-forth detection. |
| `mnemo/tests/prefs.test.ts` | Defaults, round-trip, snooze expiry, corrupt data, `isAsleep`. |
| `mnemo/tests/Mnemo.test.tsx` | French label, menu open, greeting in `aria-live` without moving focus, `m` mute/wake + persistence, ignoring `m` while typing. |

`mnemo/tests/visual/*.py` are manual Playwright capture scripts for screenshots/video; they do not assert behavior and are not part of the automated regression suite.

## 2. Gaps by finding

### CR-01 — Voice playback can leave `speaking: true`

No automated tests exist for `useVoice`. Missing:

- `ended` firing before the pending animation-frame tick → terminal state must be `{ viseme: null, speaking: false }`.
- `ended` firing after the pending tick → same terminal state.
- Media `error` after `play()` resolves → `speaking` resets and `onEnd` is invoked once.
- Autoplay rejection → state resets, no frame loop continues.
- Unmount/line change during playback → handlers removed, pending frame cancelled, no late state update.
- Auto-hide timer is scheduled after voice ends (integration with `Mnemo`).

Suggested file: `mnemo/tests/useVoice.test.ts` (new) plus one integration test in `Mnemo.test.tsx`.

### CR-02 — Invalid `targetSelector` can crash rendering

`content.test.ts:37-39` only asserts that every `point` line *has* a target. Missing:

- Every `targetSelector` parses in jsdom without throwing.
- Rendering a `point` line with `a[` or `#1` does not throw and falls back to `talk`.
- `leanToward` with an invalid selector returns `0`.
- Safe query helper returns `null` for invalid selectors.

Suggested files: `content.test.ts`, `Mnemo.test.tsx`, and a new `Highlight.test.tsx`.

### CR-03 — `useBlink` leaks/repeats loops

No tests exist for `rig/hooks.ts`. Missing:

- Disable mid-blink (force the 20% double-blink branch) → no timers remain.
- Unmount mid-blink → no timers remain, no late animation.
- Repeated enable/disable → only one loop active.
- Disabled at mount → `lid` is `0`, no timer scheduled.
- Normal 3–6 s blink and 20% double blink still work.

Suggested file: `mnemo/tests/rig-hooks.test.ts` (new), using fake timers and a mocked `animate`.

### CR-04 — Low-FPS probe counts hidden-tab time

No tests cover the probe. Missing:

- Hidden during the sample → `lowFps` stays `false`.
- Normal 60 fps visible run → `lowFps` stays `false`.
- Genuinely slow visible run → `lowFps` becomes `true`.
- Probe does not run when `render !== 'rig'`.
- Probe cleans up on unmount/render-mode change.

Suggested file: `Mnemo.test.tsx` (fake timers + mocked `requestAnimationFrame`/`performance.now`) or a focused `fps-probe` unit test if the probe is extracted.

### CR-05 — Focus is lost when overlays close programmatically

Missing:

- `Tab` out of the menu → menu stays open with natural focus, or focus returns to the mascot button.
- Mute (`SET_MODE off`) from Settings → focus returns to the mascot button (or dialog stays open).
- Snooze from Settings → same.
- Escape from menu/settings → focus returns to the mascot button (existing behavior; lock it in).

Suggested file: `Mnemo.test.tsx` (add `userEvent.tab`/focus assertions; the current tests use `fireEvent` and do not inspect focus).

### CR-06 — Mouth loop runs in `images`/`static` modes

Missing:

- `talk` bubble with `render="static"` → no periodic mouth interval / no re-render churn.
- Same for `render="images"`.
- `render="rig"` + `talk` → mouth loop runs and viseme cycles.
- Reduced motion → no loop.

Suggested file: `Mnemo.test.tsx` or a focused `Rig`/`useMouthLoop` test.

### CR-07 — Media-query store resubscribes on every render

Missing:

- Spy on `matchMedia().addEventListener`/`removeEventListener`; advance the 500 ms clock; assert no repeated resubscription for the same query.
- A `change` event still updates the hook.
- Server snapshot fallback returns `false`.

Suggested file: `Mnemo.test.tsx` or a small `useMedia` test if extracted.

### CR-08 — `Highlight` reads layout every frame

Missing:

- Measurement is bounded (once, or only on scroll/resize), not once per frame.
- Target removal stops/idles the loop and hides the ring.
- `still` mode does not start a continuous loop.
- Invalid selector does not throw.

Suggested file: `mnemo/tests/Highlight.test.tsx` (new).

### CR-09 — `m.speaking` is never true

Missing:

- If the machine keeps the field: integration test with mocked audio asserting `m.speaking` is true during playback and false after end/error/cancel.
- If the field is removed: no test needed, but the voice lifecycle tests from CR-01 should cover the replacement.

Suggested file: `Mnemo.test.tsx` / `machine.test.ts`.

### CR-10 — `navigate.to` accepts protocol-relative URLs

Missing:

- Schema accepts `/map`, `/annee/2026`, `/room?id=3`.
- Schema rejects `//evil.example`, `///evil.example`, `/\evil.example`, `https://evil.example`.
- Content test asserts every `navigate` action in `LINES` is a same-origin absolute path.

Suggested file: `content.test.ts`.

### CR-11 — `restore.first` and `targetExists` go stale

Missing:

- Rules: `restored: 0 → 2` jump still selects `restore.first` (after the fix).
- Rules: a milestone and first restoration in the same tick do not consume each other's signal.
- Component: target inserted after the point line renders → pose becomes `point`, highlight appears.
- Component: target removed while the line is visible → pose falls back to `talk`, highlight disappears.
- Component: target moves → lean updates.

Suggested files: `rules.test.ts`, `Mnemo.test.tsx`.

## 3. Cross-cutting test infrastructure gaps

1. **No test actually runs voice playback.** `useVoice` is untested; `Mnemo.test.tsx` uses `prefs.voice` default `false`.
2. **`matchMedia` is mocked to always return `true`.** In `Mnemo.test.tsx:8`, both `(prefers-reduced-motion: reduce)` and `(max-width: 640px)` return `matches: true`. As a result every component test runs in reduced/small mode. Full `rig` mode, the low-FPS probe, and the mouth loop are effectively unexercised.
3. **No focus assertions.** The suite never checks `document.activeElement` after menu/settings interactions.
4. **No timer-leak assertions.** `cleanup()` runs, but no test asserts `vi.getTimerCount() === 0` after unmount or mode changes.
5. **No DOM-mutation tests.** Target existence, highlight tracking, and stale `targetExists` require adding/removing/moving elements.
6. **Visual scripts are not assertions.** The Playwright scripts capture images but do not fail on regressions.
7. **Tests could not be executed during the review.** `mnemo/node_modules` is absent and `pnpm` is not installed, so this gap list is based on reading the test sources, not on coverage reports.

## 4. Suggested priority for adding tests

1. **CR-01** voice lifecycle and auto-hide (highest-risk untested code).
2. **CR-02** invalid selector + **CR-11** stale target (crash and correctness).
3. **CR-03** `useBlink` with fake timers (cheap, catches leaks).
4. **CR-05** focus management (accessibility regression).
5. **CR-04** FPS probe visibility handling.
6. **CR-06 / CR-07 / CR-08** performance behavior (bounded measurement, no loops).
7. **CR-09 / CR-10** state-wiring and schema validation.

## 5. Relationship to `docs/refactoring-review/`

The clean-code review did not include a test-gap document. This file is the test companion to the runtime findings in this directory and does not overlap with a specific clean-code finding. The only direct overlap is CR-03/CC-03 (`useBlink`), for which the tests above extend the clean-code recommendation with the `enabled`-toggle scenario.
