# CC-06 — Milestone Concept Duplicated Four Times

- **Finding ID:** CC-06
- **Severity:** Medium
- **Priority:** P2
- **Affected files:** `mnemo/src/rules.ts` — `Signal` union (lines 15–21), `CONDITIONS`
  (lines 57–60), `CONSUMES` (lines 100–108), `crossedMilestones` (lines 165–171)
- **Related:** `mnemo/content/rules.json` (milestone entries, lines 12–31),
  `mnemo/tests/rules.test.ts` (lines 47–52, 79–83)

## Current problem

The milestone set `25 / 50 / 75 / 100` is hard-coded in four separate places:

```ts
// Signal union
| 'milestone.25' | 'milestone.50' | 'milestone.75' | 'milestone.100'

// CONDITIONS
'milestone.25': (c) => has(c, 'milestone.25'),
'milestone.50': (c) => has(c, 'milestone.50'),
'milestone.75': (c) => has(c, 'milestone.75'),
'milestone.100': (c) => has(c, 'milestone.100'),

// CONSUMES
'milestone.25': ['milestone.25', 'restored'],
'milestone.50': ['milestone.50', 'restored'],
'milestone.75': ['milestone.75', 'restored'],
'milestone.100': ['milestone.100', 'restored'],

// crossedMilestones
for (const m of [25, 50, 75, 100] as const) { ... }
```

In addition, `content/rules.json` repeats each milestone trigger with its priority and `once` flag.

## Relevant principle

- **DRY:** one conceptual list should have one canonical representation.
- **Open/closed principle:** adding a milestone should extend behavior by changing data, not by
  editing several switch-like structures.
- **Type safety:** the trigger names and the signal union should be linked so they cannot drift.

## Why it matters

- **Four edits per change:** adding `milestone.10` (or renaming) requires touching the union, both
  records, and the loop — easy to miss one, producing a silent dead rule.
- **Type drift:** the `Signal` union and the string keys in `CONDITIONS`/`CONSUMES` are only related
  by convention; TypeScript will not flag a mismatch across records.
- **Test blind spot:** the content test verifies that every configured rule has a condition and a
  line, but not that the milestone lists agree.

## Recommended solution

Define the milestone set once and derive everything from it:

```ts
export const MILESTONES = [25, 50, 75, 100] as const;
export type Milestone = (typeof MILESTONES)[number];
export type MilestoneSignal = `milestone.${Milestone}`;
```

Then:

- Compose `Signal` from `MilestoneSignal` plus the non-milestone signals.
- Build the milestone entries of `CONDITIONS` and `CONSUMES` by iterating `MILESTONES` with
  `Object.fromEntries`, instead of writing them by hand.
- Implement `crossedMilestones` by iterating `MILESTONES`.

```ts
const milestoneConditions = Object.fromEntries(
  MILESTONES.map((m) => [`milestone.${m}`, (c: RuleContext) => has(c, `milestone.${m}` as Signal)]),
) as Record<MilestoneSignal, (c: RuleContext) => boolean>;

export const CONDITIONS: Record<string, (c: RuleContext, cfg: RuleConfig) => boolean> = {
  ...milestoneConditions,
  // ...non-milestone conditions
};
```

## Potential risks

- **Type ergonomics:** template-literal types can make `has()` calls need a small cast; keep the
  cast local and well-commented.
- **Ordering:** `crossedMilestones` must still return milestones in ascending order, matching the
  current behavior and tests.
- **Config coupling:** `content/rules.json` still lists milestones separately. Consider generating
  or validating those entries against `MILESTONES` (see the test recommendation below).

## Suggested tests

- Existing: `crossedMilestones` cases in `mnemo/tests/rules.test.ts:79–83`.
- Add a test asserting every `MILESTONES` entry has both a condition and a `CONSUMES` entry.
- Add a test asserting every milestone trigger present in `content/rules.json` belongs to
  `MILESTONES`, and vice versa, to catch configuration drift.
- Add a test that crossing several milestones returns all crossed values in ascending order.
