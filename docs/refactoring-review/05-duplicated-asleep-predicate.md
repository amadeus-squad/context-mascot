# CC-05 — Duplicated "Asleep" Predicate

- **Finding ID:** CC-05
- **Severity:** Medium
- **Priority:** P2
- **Affected files:** `mnemo/src/machine.ts` (lines 67–68), `mnemo/src/prefs.ts` (lines 53–54)
- **Related:** `mnemo/tests/prefs.test.ts` (lines 30–34) exercises the duplicate directly

## Current problem

Two functions implement the identical sleep rule:

```ts
// machine.ts:67-68
export const asleep = (s: Pick<MachineState, 'mode' | 'snoozeUntil'>, now: number) =>
  s.mode === 'off' || (s.snoozeUntil !== null && s.snoozeUntil > now);

// prefs.ts:53-54
export const isAsleep = (p: Pick<Prefs, 'mode' | 'snoozeUntil'>, now: number) =>
  p.mode === 'off' || (p.snoozeUntil !== null && p.snoozeUntil > now);
```

They operate on structurally identical inputs (`mode` + `snoozeUntil`) and produce identical
results. `prefs.isAsleep` appears to be used only by its own unit test, so in practice it is a
second copy of the rule with no distinct caller.

## Relevant principle

- **DRY (Don't Repeat Yourself):** a single business rule should have a single definition.
- **Single source of truth:** "asleep" is one concept; multiple implementations can diverge.
- **Cohesion:** the predicate belongs with the state it describes, not duplicated in a storage module.

## Why it matters

- **Divergence risk:** a future change to sleep semantics (for example treating `quiet` differently,
  or adding an "inactive" mode) must be made in two places; missing one produces inconsistent
  behavior.
- **Misleading surface:** exporting two names for the same rule invites callers to pick arbitrarily.
- **Test duplication:** tests assert the same logic twice, adding maintenance without extra coverage.

## Recommended solution

Keep exactly one implementation and have both call sites use it. Two reasonable options:

1. **Shared predicate module** (preferred to avoid coupling `prefs` to the machine):

   ```ts
   // e.g. src/sleep.ts
   export interface SleepState { mode: Mode; snoozeUntil: number | null; }
   export const isAsleep = (s: SleepState, now: number) =>
     s.mode === 'off' || (s.snoozeUntil !== null && s.snoozeUntil > now);
   ```

   Then `machine.ts` re-exports or imports `isAsleep`, and `prefs.ts` imports it too.

2. **Single owner in `machine.ts`**, with `prefs.ts` importing `asleep`. This is simpler but makes
   the storage module depend on the machine module; evaluate the layering trade-off.

Regardless of option, delete the redundant export so there is one public name for the predicate.

## Potential risks

- **Layering direction:** avoid a circular import between `prefs` and `machine`. A tiny shared
  module avoids cycles.
- **Type widening:** the shared input type should remain narrow (`mode` + `snoozeUntil`) so both
  `MachineState` and `Prefs` satisfy it structurally.
- **Public API:** `machine.ts` may be imported by hosts; if `asleep` is part of the internal surface,
  confirm whether it must be preserved.

## Suggested tests

- Keep a single test for the consolidated predicate covering: `mode: 'off'`, a future
  `snoozeUntil`, an expired `snoozeUntil`, and `snoozeUntil: null`.
- Remove or redirect the duplicate `prefs.test.ts` case so the rule is tested once.
- Add a regression test asserting `machine.asleep` and the prefs path agree for representative
  inputs (if both remain publicly observable).
