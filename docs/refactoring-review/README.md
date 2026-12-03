# Mnémo Core Module — Clean Code Refactoring Review

**Status:** Documentation only. No source code, tests, or configuration have been modified.
**Reviewed module:** `mnemo/src/` (the core mascot module)
**Review type:** High-signal clean-code / maintainability audit
**Date:** 2026-12-03

## 1. Overview

This directory documents a high-signal clean-code review of the `mnemo/` core module of the
context-mascot repository. The review focused on maintainability risks rather than exhaustive
style nitpicks: single-responsibility violations, duplicated concepts, impure React patterns,
resource-lifecycle bugs, and split configuration sources.

Each finding is documented in its own file with a stable ID, severity, affected files and
approximate line numbers, the underlying principle, why it matters, a recommended solution,
potential risks, suggested tests, and a priority.

The findings below describe **current code and recommendations**. They do **not** claim that any
change has been implemented. Every recommendation is behavior-preserving unless explicitly noted.

## 2. Scope of the analysis

The review covered the following production sources and their supporting content/tests:

| Area | Files |
| --- | --- |
| Orchestration | `mnemo/src/Mnemo.tsx`, `mnemo/src/index.ts` |
| State machine | `mnemo/src/machine.ts` |
| Rules engine | `mnemo/src/rules.ts` |
| Content & validation | `mnemo/src/content.ts`, `mnemo/content/*.json` |
| Preferences | `mnemo/src/prefs.ts` |
| Adapter contract | `mnemo/src/adapter.ts`, `mnemo/src/types.ts` |
| Rig / rendering | `mnemo/src/rig/Rig.tsx`, `Parts.tsx`, `hooks.ts`, `presets.ts`, `mnemo/src/assets.ts` |
| UI | `mnemo/src/ui/Bubble.tsx`, `Menu.tsx`, `Highlight.tsx` |
| Voice | `mnemo/src/voice/useVoice.ts` |
| Tests | `mnemo/tests/*` |

Out of scope: host application code, the `game/` integration, build scripts, and visual assets.

## 3. Summary of findings

| ID | Severity | Title | Primary location | Priority |
| --- | --- | --- | --- | --- |
| CC-01 | High | `Mnemo.tsx` is a god component (SRP) | `Mnemo.tsx:47-357` | P3 (largest, do last) |
| CC-02 | High | Side effects inside React state updaters | `Mnemo.tsx:66-77` | P1 |
| CC-03 | High | `useBlink` timer/animation leak after unmount | `rig/hooks.ts:59-82` | P1 |
| CC-04 | High | DOM measurement during render | `Mnemo.tsx:288-292` | P2 |
| CC-05 | Medium | Duplicated "asleep" predicate | `machine.ts:67-68`, `prefs.ts:53-54` | P2 |
| CC-06 | Medium | Milestone concept duplicated four times | `rules.ts:15-21,57-60,100-108,165-171` | P2 |
| CC-07 | Medium | Rule timing constants split between JSON and TS | `rules.ts:66-96`, `content/rules.json` | P3 |
| CC-08 | Medium | Pose list defined twice | `types.ts:3-4`, `content.ts:18` | P2 |
| CC-09 | Medium | Unused Motion preset + inline duplication | `presets.ts:34`, `Mnemo.tsx:341-342` | P3 |
| CC-10 | Low | Adapter cleanup return, magic numbers, placeholder/count duplication | multiple | P4 |

Severity reflects the impact on correctness and long-term maintainability. Priority reflects the
recommended order of implementation.

## 4. What is already in good shape

These strengths are worth preserving while refactoring:

- `machine.ts` is a pure reducer with no React or timer coupling.
- `rules.ts` is a set of pure functions; the redesign around a pure `RuleContext` makes it testable.
- The adapter boundary (`adapter.ts`, `types.ts`) keeps host knowledge out of the module.
- Content is validated with Zod at load time (`content.ts`), and tests assert content invariants.
- The rig is already decomposed into subcomponents and helpers (`Rig.tsx`, `Parts.tsx`, `hooks.ts`).
- Accessibility is explicitly handled (French labels, `aria-live`, keyboard support, focus return).

## 5. Recommended implementation order

1. **CC-02** — Remove side effects from state updaters. Small, isolated, improves correctness.
2. **CC-03** — Add a cancellation guard to `useBlink`. Small and prevents a real leak.
3. **CC-04** — Move DOM measurement out of the render body.
4. **CC-05 / CC-06 / CC-08** — Consolidate duplicated concepts into single sources of truth.
   These are behavior-preserving and covered by unit tests.
5. **CC-07 / CC-09** — Centralize rule timing constants and resolve the unused preset.
6. **CC-01** — Extract hooks from the god component. Largest change; benefits from the smaller,
   test-covered cleanups landing first.
7. **CC-10** — Low-priority polish as capacity allows.

## 6. Document index

- [CC-01 — Mnemo god component](./01-mnemo-god-component.md)
- [CC-02 — React state updater side effects](./02-react-state-updater-side-effects.md)
- [CC-03 — useBlink timer cleanup](./03-useblink-timer-cleanup.md)
- [CC-04 — DOM measurement during render](./04-dom-measurement-during-render.md)
- [CC-05 — Duplicated asleep predicate](./05-duplicated-asleep-predicate.md)
- [CC-06 — Milestone single source of truth](./06-milestone-single-source-of-truth.md)
- [CC-07 — Rule configuration](./07-rule-configuration.md)
- [CC-08 — Pose definition duplication](./08-pose-definition-duplication.md)
- [CC-09 — Motion preset duplication](./09-motion-preset-duplication.md)
- [CC-10 — Low-priority findings](./10-low-priority-findings.md)

## 7. Verification note

These documents are the only additions made by this task. They live under
`docs/refactoring-review/` and do not alter, move, or delete any existing project file.
