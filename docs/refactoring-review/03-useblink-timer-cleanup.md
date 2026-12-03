# CC-03 — `useBlink` Timer and Animation Cleanup

- **Finding ID:** CC-03
- **Severity:** High
- **Priority:** P1 (small fix, prevents a real leak)
- **Affected files:** `mnemo/src/rig/hooks.ts` (function `useBlink`, lines 59–82)
- **Related:** `mnemo/src/rig/Rig.tsx` (the `Hops` cleanup at lines 176–180 is a good reference)

## Current problem

`useBlink` runs an async blink loop and schedules the next blink with `setTimeout`. The effect
cleanup only clears the most recent timeout:

```ts
// lines 66–80 (abridged)
let t: ReturnType<typeof setTimeout>;
const blink = async () => {
  await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
  if (Math.random() < 0.2) {
    await new Promise((r) => setTimeout(r, 140));
    await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
  }
  schedule();                 // may run after unmount
};
const schedule = () => {
  t = setTimeout(blink, 3000 + Math.random() * 3000);
};
schedule();
return () => clearTimeout(t);
```

There is no cancellation flag. If the component unmounts while `blink()` is suspended on one of
its `await`s (animation or the 140 ms double-blink delay), `blink()` resumes afterward and calls
`schedule()`, creating a fresh timer that the already-run cleanup can never clear. The loop then
continues indefinitely after unmount.

## Relevant principle

- **Resource lifecycle / explicit cleanup:** every timer, animation, and subscription started by an
  effect must be fully stopped by its cleanup.
- **Explicit error/termination handling:** async continuations must observe cancellation, not only
  rely on clearing the last handle.
- **Symmetry:** `Hops` already demonstrates the correct pattern by stopping its animation in
  cleanup (`Rig.tsx:176–180`).

## Why it matters

- **Leaked timer loop:** the post-unmount `setTimeout` keeps firing, waking the JavaScript event
  loop and mutating a MotionValue tied to an unmounted tree.
- **Cumulative leaks:** every mount/unmount cycle of the rig (for example when switching render
  modes or remounting the mascot) can start another independent loop, so leaks accumulate.
- **Test flakiness:** fake-timer tests can observe pending timers after unmount and behave
  unpredictably.

## Recommended solution

Add a `cancelled` guard checked after every `await` and before scheduling, and stop the animation
chain on cleanup:

```ts
useEffect(() => {
  if (!enabled) {
    lid.set(0);
    return;
  }
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const blink = async () => {
    await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
    if (cancelled) return;
    if (Math.random() < 0.2) {
      await new Promise((r) => setTimeout(r, 140));
      if (cancelled) return;
      await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
      if (cancelled) return;
    }
    schedule();
  };

  const schedule = () => {
    if (cancelled) return;
    timer = setTimeout(blink, 3000 + Math.random() * 3000);
  };

  schedule();
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}, [enabled, lid]);
```

If the short 140 ms wait should also be cancellable, use a tracked timeout handle instead of an
inline `Promise` so cleanup can clear it.

## Potential risks

- **Stopping mid-blink:** cancellation may leave the eyelid at a non-zero value. Reset `lid.set(0)`
  on cleanup if a partially closed eye would be visible, or accept that the component is unmounting.
- **Behavior parity:** the random interval (3–6 s) and 20% double-blink probability must be kept.
- **MotionValue reuse:** ensure the guard does not prevent normal blinking when `enabled` stays true.

## Suggested tests

- Use fake timers to advance time, unmount, then assert no pending timers remain
  (`vi.getTimerCount()` is `0`) and that advancing time after unmount does not throw.
- Deterministically force the double-blink branch (mock `Math.random`) and unmount during the
  140 ms wait; assert no follow-up scheduling occurs.
- Assert that when `enabled` is `false`, the lid is set to `0` and no timer is scheduled.
- Keep these tests in `mnemo/tests/` alongside existing component tests.
