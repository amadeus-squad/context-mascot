# Mnémo Core Module — Code Review Findings

**Status:** Documentation only. No source code, tests, or configuration were modified.
**Module reviewed:** `mnemo/` (`mnemo/src/**`, `mnemo/content/*.json`, `mnemo/tests/**`, `mnemo/playground/**`)
**Review type:** Static code review focused on runtime defects
**Revision reviewed:** `f555e1b` (line numbers are approximate for this revision)
**Date:** 2026-12-03

## 1. Review scope

The review covered the Mnémo module as committed at `f555e1b`:

- Orchestration and effects: `mnemo/src/Mnemo.tsx`, `mnemo/src/index.ts`
- State machine: `mnemo/src/machine.ts`
- Rules engine: `mnemo/src/rules.ts`
- Content and validation: `mnemo/src/content.ts`, `mnemo/content/lines.fr.json`, `mnemo/content/rules.json`
- Preferences and persistence: `mnemo/src/prefs.ts`
- Adapter contract: `mnemo/src/adapter.ts`, `mnemo/src/types.ts`
- Rig and rendering: `mnemo/src/rig/Rig.tsx`, `Parts.tsx`, `hooks.ts`, `presets.ts`, `mnemo/src/assets.ts`
- UI: `mnemo/src/ui/Bubble.tsx`, `Menu.tsx`, `Highlight.tsx`, `mnemo/src/ui/mnemo.css`
- Voice: `mnemo/src/voice/useVoice.ts`
- Tests: `mnemo/tests/*`
- Playground: `mnemo/playground/main.tsx`

Out of scope: the host application, the `game/` integration, build scripts, and generated visual assets.

## 2. Review methodology

This was a **static analysis review**. It was conducted by:

1. Reading every production source file in `mnemo/src/` end to end.
2. Reading the JSON content and the rules configuration.
3. Reading all existing tests to understand intended behavior and current coverage.
4. Reading the playground to understand intended adapter usage and demo scenarios.
5. Tracing call sites and effect lifecycles across files (render → effect → cleanup → event handler).
6. Reasoning about browser event ordering, React lifecycle, and resource cleanup.

**No tests were executed.** The workspace has no `mnemo/node_modules` and no `pnpm` binary installed, so the suite could not be run without installing dependencies. All findings are therefore based on code reading, not on observed runtime failures.

**No diff was reviewed.** The working tree was clean at `f555e1b`; this is a review of the committed module as a whole, not of a proposed change.

## 3. Summary of findings

| ID | Severity | Title | Primary location |
| --- | --- | --- | --- |
| [CR-01](./01-voice-speaking-stuck.md) | High | Voice can leave `speaking: true`, disabling auto-dismiss | `voice/useVoice.ts:32-54`, `Mnemo.tsx:198-203` |
| [CR-02](./02-invalid-target-selector-crash.md) | Medium | Unvalidated `targetSelector` can crash rendering | `content.ts:20`, `Mnemo.tsx:288-292`, `ui/Highlight.tsx:16,40` |
| [CR-03](./03-useblink-loop-leak.md) | Medium | `useBlink` leaks/repeats loops when disabled or unmounted mid-blink | `rig/hooks.ts:61-80` |
| [CR-04](./04-low-fps-hidden-tab.md) | Medium | Low-FPS probe counts hidden-tab time, producing a false low-FPS result | `Mnemo.tsx:137-152` |
| [CR-05](./05-focus-loss-overlays.md) | Medium | Focus is dropped when menu/settings close programmatically | `ui/Menu.tsx:33-35`, `Mnemo.tsx:323-334`, `machine.ts:70-72,86-89` |
| [CR-06](./06-mouth-loop-wrong-render-modes.md) | Low | Mouth loop runs in `images`/`static` modes where no mouth is drawn | `Mnemo.tsx:295`, `rig/Rig.tsx:45-48,228-237` |
| [CR-07](./07-media-store-resubscribe.md) | Low | Media-query store resubscribes on every render | `Mnemo.tsx:36-42,55-56` |
| [CR-08](./08-highlight-layout-polling.md) | Low | `Highlight` reads layout every animation frame indefinitely | `ui/Highlight.tsx:14-27` |
| [CR-09](./09-dead-speaking-state.md) | Low | `m.speaking` machine state is never true (dead wiring) | `machine.ts:35,49,101-102`, `Mnemo.tsx:195` |
| [CR-10](./10-navigate-protocol-relative.md) | Low | `navigate.to` accepts protocol-relative URLs | `content.ts:8` |
| [CR-11](./11-stale-restore-and-target-state.md) | Low | Stale derived state: `restore.first` and `targetExists` | `rules.ts:61`, `Mnemo.tsx:103-108,288-292` |
| [Test gaps](./12-test-coverage-gaps.md) | — | Missing regression tests for the findings above | `mnemo/tests/**` |

## 4. Severity distribution

| Severity | Count | Findings |
| --- | --- | --- |
| High | 1 | CR-01 |
| Medium | 4 | CR-02, CR-03, CR-04, CR-05 |
| Low | 6 | CR-06, CR-07, CR-08, CR-09, CR-10, CR-11 |
| **Total** | **11** | |

Severity reflects user-visible impact and likelihood, not implementation effort. Several findings are low severity but cheap to fix.

## 5. Recommended fixing order

The order below prioritizes correctness and user-visible failures, and groups changes that touch the same code paths.

1. **CR-01 — Stuck voice state.** Highest impact: a permanently stuck bubble/auto-hide. Small, isolated change in `useVoice`.
2. **CR-02 — Selector crash.** Introduce one safe DOM query helper and use it in render, `Highlight`, and `leanToward`.
3. **CR-11 — Stale restore/target state.** Do this with CR-02: derive first-restore from the transition and re-check target existence with the same helper.
4. **CR-08 — `Highlight` layout polling.** Do this with CR-02/CR-11: replace the per-frame query/measure loop with the safe helper and bounded measurement.
5. **CR-03 — `useBlink` loop leak.** Small cancellation guard; prevents runaway timers and flaky tests.
6. **CR-04 — Low-FPS false positive.** Prevents recommending degraded rendering to healthy machines.
7. **CR-05 — Focus loss.** Accessibility fix; align menu Tab and Settings mute/snooze with the existing Escape behavior.
8. **CR-06 — Mouth loop in light/static modes.** Performance and reduced-motion cleanup; gate the loop on `useLayers`.
9. **CR-07 — Media store resubscription.** Stabilize the `useSyncExternalStore` callbacks.
10. **CR-09 — Dead `speaking` state.** Decide whether the machine owns speaking state; wire it or remove it.
11. **CR-10 — Protocol-relative navigation.** Cheap defense-in-depth in the action schema.

Items 2–4 form one cluster: they share `Mnemo.tsx`, `Highlight.tsx`, and the target lookup path, and can be implemented and tested together.

## 6. Overlaps with `docs/refactoring-review/`

The earlier clean-code review is intentionally separate; it focuses on maintainability, SOLID, naming, and duplication, while this review focuses on runtime defects.

Where topics overlap:

| This review | `docs/refactoring-review/` | Relationship |
| --- | --- | --- |
| CR-03 `useBlink` loop leak | `03-useblink-timer-cleanup.md` (CC-03) | Same defect. This review adds the `enabled` toggle scenario, which is more likely than unmount alone. |
| CR-02 selector crash | `04-dom-measurement-during-render.md` (CC-04) | CC-04 covers render purity/layout reads; CR-02 covers a concrete crash from an invalid selector. |
| CR-08 `Highlight` polling | `04-dom-measurement-during-render.md` (CC-04) | CC-04 mentions moving measurement to effects; CR-08 is the continuous-polling cost in `Highlight`. |
| CR-11 target existence | `04-dom-measurement-during-render.md` (CC-04) | Related to memoized DOM existence vs. live measurement. |
| — | `02-react-state-updater-side-effects.md` (CC-02) | Not repeated here: this review found no production data-loss path, only a development/StrictMode side-effect risk. |

Clean-code findings not repeated here (god component, duplicated asleep predicate, milestones, rule configuration, pose duplication, motion preset, low-priority polish) remain documented in `docs/refactoring-review/`. This review does not claim they were fixed.

## 7. Important limitations

- **Static analysis only.** No tests were executed and no runtime reproduction was performed. Browser event-ordering findings (notably CR-01) are reasoned from API behavior and are race-dependent.
- **No diff.** The review covers the module at `f555e1b`, not a specific change.
- **Host behavior assumed.** Findings involving `adapter.run`, `onSummon`, route content mounting, and navigation assume a typical host implementation.
- **Line numbers are approximate** for revision `f555e1b` and will drift after edits.
- **Severity is judgment-based.** It reflects user impact and likelihood; it is not a formal risk score.
- **No new findings were invented in this documentation pass.** The content here reflects the original review report, reorganized into per-finding documents.

## 8. File index

- [CR-01 — Voice speaking stuck](./01-voice-speaking-stuck.md)
- [CR-02 — Invalid target selector crash](./02-invalid-target-selector-crash.md)
- [CR-03 — `useBlink` loop leak](./03-useblink-loop-leak.md)
- [CR-04 — Low-FPS hidden-tab false positive](./04-low-fps-hidden-tab.md)
- [CR-05 — Focus loss in overlays](./05-focus-loss-overlays.md)
- [CR-06 — Mouth loop in wrong render modes](./06-mouth-loop-wrong-render-modes.md)
- [CR-07 — Media store resubscription](./07-media-store-resubscribe.md)
- [CR-08 — Highlight layout polling](./08-highlight-layout-polling.md)
- [CR-09 — Dead `speaking` state](./09-dead-speaking-state.md)
- [CR-10 — Protocol-relative navigation](./10-navigate-protocol-relative.md)
- [CR-11 — Stale restore and target state](./11-stale-restore-and-target-state.md)
- [Test coverage gaps](./12-test-coverage-gaps.md)

## 9. Verification note

Only `docs/code-review/README.md` and the twelve companion Markdown files were added by this task. No existing file was modified, renamed, or deleted.
