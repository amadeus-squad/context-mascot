# CC-09 — Motion Preset: Unused `enter` Export and Inline Duplication

- **Finding ID:** CC-09
- **Severity:** Medium
- **Priority:** P3
- **Affected files:** `mnemo/src/rig/presets.ts` (line 34),
  `mnemo/src/Mnemo.tsx` (mascot button animation, lines 337–344, especially 341–342)
- **Related:** `mnemo/src/rig/Rig.tsx`, `mnemo/src/ui/Bubble.tsx`

## Current problem

`presets.ts` exports an `enter` preset that no module imports:

```ts
// presets.ts:34
export const enter = {
  initial: { opacity: 0, scale: 0.6 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, y: 12 },
};
```

Meanwhile the mascot button in `Mnemo.tsx` re-types the same values inline:

```tsx
// Mnemo.tsx:341-342 (abridged)
initial={still ? false : { opacity: 0, scale: 0.6 }}
animate={{ opacity: 1, scale: 1 }}
exit={{ opacity: 0, y: 12 }}
```

So the shared preset is dead, and the values it was meant to own are duplicated at the call site.

## Relevant principle

- **DRY:** shared animation values should be declared once.
- **No dead code:** exported but unused symbols mislead readers into thinking there is a shared
  source of truth.
- **Cohesion:** motion presets belong together in `presets.ts`, not re-created inline.

## Why it matters

- **Misleading API:** `enter` appears available and authoritative, but editing it changes nothing,
  which can waste time during debugging or tuning.
- **Inconsistent animation:** if the inline values and the preset drift, the mascot and any future
  consumer animate differently.
- **Maintenance:** tuning the entrance requires editing the component rather than the preset module.

## Recommended solution

Pick one of two consistent outcomes:

1. **Use the preset** (preferred): spread it at the call site and override only what differs.

   ```tsx
   // Mnemo.tsx
   {...(still ? {} : { initial: P.enter.initial, animate: P.enter.animate, exit: P.enter.exit })}
   ```

   Ensure `P` (the presets namespace) is imported in `Mnemo.tsx`; currently only `Rig` imports it.

2. **Remove the preset** if the entrance is intentionally component-local, and keep the inline
   values as the single definition.

Whichever is chosen, do not keep both. If the preset is kept, consider whether `Bubble.tsx:18–24`
should reuse it too, since its enter/exit values are similar but intentionally slightly different.

## Potential risks

- **Still/reduced-motion behavior:** the current inline code disables the entrance when `still` is
  true. Preserve that conditional so reduced-motion users do not get an animation.
- **Transition coupling:** the button also defines its own `transition` (`duration: still ? 0 : 0.45`).
  The preset only holds `initial`/`animate`/`exit`; keep the transition at the call site or extend
  the preset deliberately.
- **Import churn:** importing `presets` into `Mnemo.tsx` adds a module edge; it is small and already
  bundled through `Rig`.

## Suggested tests

- Existing component test already renders the mascot (`mnemo/tests/Mnemo.test.tsx`); keep it green.
- Add a reduced-motion test (mock `matchMedia` to `matches: true`) asserting the mascot renders
  without an entrance animation (no `initial` opacity/scale change).
- Since visuals are hard to assert, at minimum add a lint/typecheck guarantee that `presets.ts` has
  no unused exports (for example an ESLint `no-unused-vars`/`import/no-unused-modules` check, or a
  small unit test importing and asserting the preset shape).
