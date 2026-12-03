# CR-06 — Mouth Loop Runs in `images`/`static` Modes Where No Mouth Is Drawn

- **Finding ID:** CR-06
- **Severity:** Low
- **Priority:** P3
- **Affected files:**
  - `mnemo/src/Mnemo.tsx:295` (`mouth` derivation)
  - `mnemo/src/rig/Rig.tsx:45-48` (`useLayers`, `useMouthLoop`)
  - `mnemo/src/rig/Rig.tsx:228-237` (`useMouthLoop` interval)
  - `mnemo/src/rig/Rig.tsx:158-161` (mouth rendered only inside `Layers`)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

1. The host renders Mnémo in light (`images`) or reduced-motion (`static`) mode.
2. A `talk` line is shown.
3. `Mnemo.tsx:295` computes `mouth = 'loop'` whenever the pose is `talk` and there is a bubble, regardless of render mode.
4. `Rig.tsx:48` calls `useMouthLoop(mouth)` unconditionally, which starts a 5.5 Hz interval (`Rig.tsx:232`).
5. The only consumer of the returned viseme is `Layers` (`Rig.tsx:158-161`), and `Layers` is not rendered when `useLayers` is false (`Rig.tsx:45`, 79-88).

Result: a `setInterval` runs and `Rig` re-renders at ~5.5 Hz while no mouth is drawn. The same happens in `static` (reduced-motion) mode.

## Technical explanation

- `mouth` is derived independently of `render` in `Mnemo`.
- `useMouthLoop` starts the interval whenever `mouth === 'loop'`, with no knowledge of whether the mouth will be rendered.
- `useLayers = render === 'rig' && (pose === 'idle' || pose === 'talk')` is the actual gate for `Layers`, so in `images`/`static` the value is computed but unused.
- The interval causes a React re-render of `Rig` every ~181 ms for the lifetime of the bubble, which is the opposite of the intent of the light/reduced modes.

## User-facing impact

- Wasted CPU and battery in the modes explicitly chosen to be lighter.
- Reduced-motion users still pay for an animation timer even though nothing animates.
- On low-end devices, this can contribute to the low frame rate that CR-04 tries to detect, potentially triggering an unnecessary light-mode recommendation.

## Recommended fix

Gate the loop on whether the mouth will be rendered. The simplest change is in `Rig`:

```ts
const viseme = useMouthLoop(useLayers ? mouth : null);
```

or, equivalently, pass `still || render !== 'rig' ? null : mouth` from `Mnemo`. Inside `useMouthLoop`, ensure the interval is cleared when `mouth !== 'loop'` (already handled by the effect dependency). Consider also not re-rendering `Rig` when nothing consumes the value.

## Suggested regression tests

- Render a `talk` bubble with `render="static"` and fake timers; advance time and assert no interval is scheduled / no periodic re-render occurs.
- Same for `render="images"`.
- Render `render="rig"` with a `talk` bubble and assert the mouth loop does run and the viseme cycles.
- Verify reduced-motion (`prefers-reduced-motion: reduce`) does not start the loop.

## Dependencies and related findings

- **CR-01** — Voice/viseme state feeds the same mouth selection path; a stuck `speaking` state is a separate issue but affects what the mouth shows.
- **CR-04** — This wasted work can influence the low-FPS probe's result.
- **CR-07 / CR-08** — Other performance findings in the same overlay tree.
- No direct equivalent in `docs/refactoring-review/`.
