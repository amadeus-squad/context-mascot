# Review follow-up — status

Answers to [`code-review/`](./code-review/README.md) (CR) and [`refactoring-review/`](./refactoring-review/README.md) (CC).
Each finding was checked against the code at `aeca2f2`; all of them were confirmed.
Regression tests fail on the old code and pass on the fix.

Verification: `npm run typecheck` clean, `npm test` **69 tests passing** (33 before), playground build OK,
point line + highlight checked in headless Chromium (follows scrolling, no page error).

## Runtime defects (`code-review/`)

| ID | Status | Fix | Tests |
| --- | --- | --- | --- |
| CR-01 | Fixed | `useVoice`: one terminal path (`ended`, `error`, `abort`, refused autoplay); a frame queued before `ended` can no longer set `speaking` back to true; handlers removed and source unloaded on cleanup | `tests/useVoice.test.tsx` |
| CR-02 | Fixed | `querySafe`: an invalid selector behaves like a missing target (`point` → `talk`), no throw during render | `tests/target.test.tsx` |
| CR-03 | Fixed | `useBlink`: cancellation check after every `await`, both timers cleared, animation stopped | `tests/hooks.test.tsx` |
| CR-04 | Fixed | `useLowFps` (`src/env.ts`): frame deltas only, gaps > 250 ms dropped, paused while the tab is hidden, reset when the render mode changes | `tests/hooks.test.tsx` |
| CR-05 | Fixed | Tab out of the menu and the « Muet » / « Sieste » settings hand focus back to Mnémo, like Escape | `tests/review-fixes.test.tsx` |
| CR-06 | Fixed | the mouth loop only runs when the layers draw a mouth (not in `images` / `static`) | `tests/hooks.test.tsx` |
| CR-07 | Fixed | `useMedia`: one stable store per query, subscribes once | `tests/hooks.test.tsx` |
| CR-08 | Fixed | `useTarget` measures on scroll / resize / target size / DOM changes, at most once per frame; no endless rAF loop | `tests/target.test.tsx` |
| CR-09 | Fixed (option B) | the machine's unused `speaking` state and `SPEAKING` event are removed; `useVoice` owns voice state | existing machine tests |
| CR-10 | Fixed | `navigate.to` must match `^/(?![/\\])`: `//host`, `/\host`, `///host` rejected | `tests/review-fixes.test.tsx` |
| CR-11a | Fixed | new `restored.first` signal set on the `0 → n` transition, so a coalesced `0 → 2` keeps its line | `tests/review-fixes.test.tsx` |
| CR-11b | Fixed | target existence is tracked (appears late / disappears), not memoised on the selector | `tests/target.test.tsx` |
| Test gaps | Done | the scenarios listed in `12-test-coverage-gaps.md` are covered by the files above | — |

Note on CR-11a: milestones also consume `restored.first`. When the first restoration crosses a milestone,
the milestone line wins and the first-restoration line is not shown 45 s later as a second message.
This differs slightly from the doc's suggestion, on purpose: one message per restoration.

## Clean code (`refactoring-review/`)

| ID | Status | Change |
| --- | --- | --- |
| CC-01 | Done | `Mnemo.tsx` 359 → 234 lines: `hooks/useHostTracking.ts`, `hooks/usePrefs.ts`, `hooks/useOverlays.ts`, `env.ts`, `useTarget` |
| CC-02 | Done | pure state updaters; one effect persists the preferences |
| CC-03 | Done | same fix as CR-03 |
| CC-04 | Done | same fix as CR-02 / CR-08 / CR-11b: no DOM read during render |
| CC-05 | Done | one `isAsleep` in `src/sleep.ts` (machine re-exports it); the duplicate in `prefs.ts` is gone |
| CC-06 | Done | `MILESTONES` drives the signal type, conditions, consumed signals and `crossedMilestones` |
| CC-07 | Done | every hint delay moved to `content/rules.json` (`hintsMs`, `mapMs`, `roomMs`, `cardMs`), validated by Zod |
| CC-08 | Done | `POSES` `as const` feeds both `Pose` and the Zod enum; the `& { state: Pose }` cast is gone |
| CC-09 | Done | the mascot entrance uses `P.enter` |
| CC-10.1 | Done | adapter unsubscribe returns `void` |
| CC-10.2 | Partly | mascot sizes and reading times are named (`SIZE`, `READ_MS`); rig drawing offsets left as is: they are art coordinates of the source sheet, renaming them brings no safety without visual regression tests |
| CC-10.3 | Done | one placeholder pattern for `isStatic` and `fill` (fresh RegExp per use) |
| CC-10.4 | Done | `MIN_LINES` / `MAX_LINES` exported and reused by the test |
