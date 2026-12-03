# CC-08 — Pose Definition Duplication

- **Finding ID:** CC-08
- **Severity:** Medium
- **Priority:** P2
- **Affected files:** `mnemo/src/types.ts` (lines 3–4), `mnemo/src/content.ts`
  (`lineSchema`, lines 15–23)
- **Related:** `mnemo/src/rig/Rig.tsx`, `mnemo/playground/main.tsx` (consumes `POSES`)

## Current problem

The set of poses is declared twice:

```ts
// types.ts:3-4
export type Pose = 'idle' | 'talk' | 'think' | 'point' | 'happy' | 'sleep';
export const POSES: readonly Pose[] = ['idle', 'talk', 'think', 'point', 'happy', 'sleep'];

// content.ts:18
state: z.enum(['idle', 'talk', 'think', 'point', 'happy', 'sleep']),
```

The `Line` type then re-asserts the same union:

```ts
// content.ts:23
export type Line = z.infer<typeof lineSchema> & { state: Pose };
```

The `& { state: Pose }` intersection works only because the two unions happen to be identical; it is
a manual synchronization rather than a derived constraint.

## Relevant principle

- **DRY / single source of truth:** a domain enumeration should be declared once.
- **Type safety by construction:** derived types prevent the runtime schema and the TypeScript type
  from drifting.
- **Consistency:** the rig, content validation, and playground should all agree on the same set.

## Why it matters

- **Silent drift:** adding a pose to `Pose`/`POSES` without updating the Zod literal (or vice versa)
  passes type checking but fails at runtime content validation, or vice versa.
- **Confusing type intersection:** the `& { state: Pose }` exists only to paper over the duplicate
  definition; a reader cannot tell which declaration is authoritative.
- **Playground coupling:** `POSES` is used to render pose buttons, so a mismatch surfaces as a UI
  inconsistency.

## Recommended solution

Declare the pose tuple once, as `const`, and derive both the type and the schema from it:

```ts
// types.ts
export const POSES = ['idle', 'talk', 'think', 'point', 'happy', 'sleep'] as const;
export type Pose = (typeof POSES)[number];
```

```ts
// content.ts
import { POSES, type Pose } from './types';

export const lineSchema = z.object({
  // ...
  state: z.enum(POSES),
  // ...
});

export type Line = z.infer<typeof lineSchema>; // state is now Pose automatically
```

This removes the redundant intersection and guarantees the schema and type share one definition.
If `POSES` must remain a `readonly Pose[]` for consumers, keep the `as const` tuple as the canonical
value and the derived type; consumers can still map over it.

## Potential risks

- **`z.enum` input shape:** Zod's `z.enum` expects a non-empty tuple of string literals; the
  `as const` tuple satisfies this. Do not widen `POSES` to `string[]`.
- **Public API:** `Pose` and `POSES` are exported from `types.ts` and re-exported through `index.ts`;
  keep those names stable.
- **Type inference change:** `Line['state']` becomes `Pose` via inference; verify no downstream code
  relied on the previous intersection identity (it should be equivalent).

## Suggested tests

- Add a compile-time/type test asserting `Line['state']` is assignable to and from `Pose`.
- Add a runtime test that parsing a line with each value of `POSES` succeeds, and that an unknown
  state fails.
- Keep the existing content validation tests (`content.test.ts`) green; they already assert pose
  targets and content invariants.
