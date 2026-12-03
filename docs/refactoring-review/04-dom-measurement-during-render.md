# CC-04 — DOM Measurement During Render

- **Finding ID:** CC-04
- **Severity:** High
- **Priority:** P2
- **Affected files:** `mnemo/src/Mnemo.tsx` (lines 288–292), `mnemo/src/ui/Highlight.tsx`
  (lines 7–46)
- **Related:** `mnemo/src/rig/hooks.ts` (`useLookAt` uses the correct rAF/effect approach)

## Current problem

The render body measures layout and queries the DOM directly:

```ts
// lines 288–292
const target = m.bubble?.line.state === 'point' ? m.bubble.line.targetSelector ?? null : null;
const targetExists = useMemo(() => (target ? document.querySelector(target) !== null : false), [target]);
let pose = forcePose ?? poseOf(m, now);
if (pose === 'point' && !forcePose && !targetExists) pose = 'talk';
const lean = pose === 'point' && targetExists ? leanToward(target, buttonRef.current) : 0;
```

`leanToward` (`Highlight.tsx:38–46`) calls `document.querySelector` and
`getBoundingClientRect`, i.e. it reads layout. `targetExists` also queries the DOM inside a
`useMemo` that runs during render.

## Relevant principle

- **Render purity:** React render functions should be pure and free of side effects. Reading layout
  is an observable side effect and can return different values on each render.
- **Separation of concerns:** geometry is a layout concern; it should not live in the render phase.
- **Performance-aware design:** repeated layout reads can force synchronous reflow.

## Why it matters

- **Layout thrash:** while a `point` line is active, every render reads layout in the render phase.
  If a write and a read interleave across components, the browser must recompute layout
  synchronously, which hurts frame time on lower-end devices.
- **Impure rendering:** React may render without committing; measuring during render can observe a
  layout that is never shown.
- **SSR fragility:** `targetExists` touches `document` during render. It is short-circuited when
  `target` is null, but the pattern is one state change away from a server-render crash.
- **Hidden dependency:** the lean value depends on external DOM state that React does not track, so
  it will not update when the target moves unless an unrelated re-render happens.

## Recommended solution

Move measurement into an effect and store the result in state or a MotionValue:

1. **Existence check:** perform `document.querySelector(target)` inside a `useEffect` keyed on
   `target`, and store `targetExists` in state. Clean up by clearing it when `target` is null.
2. **Lean:** compute the lean in a `useLayoutEffect`/`useEffect` after render, or use a
   `MutationObserver`/`ResizeObserver`/scroll listener as `Highlight` does with rAF. Feed the result
   to the rig via state or a MotionValue.
3. **Single owner for geometry:** consider having `Highlight` (already measuring via rAF) report the
   target's rect, and derive the lean from that rect rather than measuring twice.
4. **Pose fallback:** keep the rule "point without an existing target falls back to talk" but base
   it on the state value produced by the effect.

Sketch:

```ts
const target = m.bubble?.line.state === 'point' ? m.bubble.line.targetSelector ?? null : null;
const [targetExists, setTargetExists] = useState(false);
const [lean, setLean] = useState(0);

useLayoutEffect(() => {
  if (!target) { setTargetExists(false); setLean(0); return; }
  const measure = () => {
    setTargetExists(document.querySelector(target) !== null);
    setLean(leanToward(target, buttonRef.current));
  };
  measure();
  // optionally re-measure on scroll/resize via rAF or observers
}, [target]);
```

## Potential risks

- **Extra render:** moving measurement to an effect may add one render before the lean/existence is
  known. This is normally imperceptible and safer than measuring during render.
- **Flicker:** ensure the pose fallback (`point → talk`) does not visibly flash. Initialize state
  conservatively or compute the fallback after the first measurement.
- **Measurement timing:** `useLayoutEffect` avoids visible flicker but blocks paint; prefer plain
  `useEffect` unless flicker is observed.
- **Observer cleanup:** any scroll/resize/observer listeners must be removed.

## Suggested tests

- Render a `point` line with a selector that does not exist and assert the rendered pose falls back
  to `talk`.
- Render a `point` line with an existing target and assert the highlight appears; move the element
  and assert the lean/highlight updates.
- Mount in an environment without `document` (SSR smoke test) and assert rendering does not throw.
- Ensure no `getBoundingClientRect`/`querySelector` calls happen during the render phase (assert via
  spies that calls occur only after effects run).
