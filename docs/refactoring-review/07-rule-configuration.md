# CC-07 — Rule Configuration: Timing Constants Split Between JSON and TypeScript

- **Finding ID:** CC-07
- **Severity:** Medium
- **Priority:** P3
- **Affected files:** `mnemo/src/rules.ts` (`CONDITIONS`, lines 66–96),
  `mnemo/src/content.ts` (`ruleConfigSchema`, lines 28–45),
  `mnemo/content/rules.json` (top-level tunables and rule list)
- **Related:** `mnemo/tests/rules.test.ts`, `mnemo/tests/content.test.ts`

## Current problem

Some rule timings are externalized and validated in JSON (`minGapMs`, `idleMs`, `userBusyMs`,
`snoozeMs`, `laterMs`, `backForthWindowMs`, `happyMs`, `thinkMs`), while others are hard-coded in
`CONDITIONS`:

| Trigger | Hard-coded threshold | Location |
| --- | --- | --- |
| `gate.hint` | `sceneMs > 12_000` | `rules.ts:66` |
| `discovery.hint` | `sceneMs > 15_000` | `rules.ts:70` |
| `revelation.core` | `sceneMs > 25_000` | `rules.ts:72` |
| `map.annee/pays/categorie` | `routeMs > 5_000` | `rules.ts:75–77` |
| `map.switch` | `routeMs > 30_000` | `rules.ts:78` |
| `room.enter` | `routeMs < 10_000` | `rules.ts:80` |
| `room.space` | `routeMs > 12_000` | `rules.ts:81` |
| `room.next` | `sceneMs > 25_000` | `rules.ts:82` |
| `room.nav` | `sceneMs > 45_000` | `rules.ts:83` |
| `card.book` | `detailMs > 8_000` | `rules.ts:85` |

The result is two configuration sources for one concern: tuning a hint delay sometimes means editing
JSON and sometimes editing TypeScript.

## Relevant principle

- **Separation of configuration from logic:** tunable values should live in one place, not be
  scattered through condition closures.
- **Open/closed principle:** adapting pacing should not require editing rule logic.
- **Single source of truth:** all rule tunables belong to one validated schema.

## Why it matters

- **Designer/author friction:** content or pacing changes that should be data-only require code
  changes and a redeploy of the module.
- **Inconsistent validation:** JSON values are range-checked by Zod (`ruleConfigSchema`); hard-coded
  numbers get no such validation and can be inconsistent (for example a hint after the idle
  threshold).
- **Discoverability:** it is hard to see the complete timing model without reading TypeScript.

## Recommended solution

Extend `ruleConfigSchema` and `rules.json` with the missing values, grouped logically, then read them
from `cfg` inside `CONDITIONS`:

```jsonc
{
  "minGapMs": 45000,
  "idleMs": 20000,
  "userBusyMs": 2500,
  // ...
  "hints": {
    "gateMs": 12000,
    "discoveryMs": 15000,
    "revelationCoreMs": 25000
  },
  "map": { "viewMs": 5000, "switchMs": 30000 },
  "room": { "enterWindowMs": 10000, "spaceMs": 12000, "nextMs": 25000, "navMs": 45000 },
  "card": { "bookMs": 8000 }
}
```

Then conditions read from `cfg`, e.g. `c.sceneMs > cfg.hints.gateMs`. If a full grouping is too
large a change, a smaller step is to add them as flat fields with clear names.

Keep `CONDITIONS` as pure predicates that depend only on `RuleContext` and `RuleConfig`.

## Potential risks

- **Schema migration:** `rules.json` must be updated together with the schema, or parsing will fail
  at module load (Zod `.parse` in `content.ts:48`).
- **Default behavior:** the numeric values must be preserved exactly to avoid changing pacing.
- **Nested config churn:** grouping values changes access paths and can be a wide diff. A flat
  first step may be safer.
- **Type inference:** ensure `RuleConfig` remains inferred from the schema so conditions get the new
  fields with full type safety.

## Suggested tests

- Existing: `content.test.ts` validates rule/condition/line consistency.
- Add a test asserting every timing field exists and is a positive integer, either via schema
  coverage or a representative `RULES` shape assertion.
- Add regression tests for boundary behavior using the config values instead of literal numbers:
  for example a hint fires just after `cfg.hints.gateMs` and not before.
- Add a test that changing a config value (through an injected `RuleConfig`) changes the firing
  threshold, proving conditions are truly config-driven.
