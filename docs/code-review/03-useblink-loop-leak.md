# CR-03 — `useBlink` Leaks or Repeats Blink Loops When Disabled or Unmounted Mid-Blink

- **Finding ID:** CR-03
- **Severity:** Medium
- **Priority:** P2
- **Affected files:**
  - `mnemo/src/rig/hooks.ts:61-80` (`useBlink`)
  - `mnemo/src/rig/Rig.tsx:45-48` (`useLayers`, `useBlink(useLayers)`)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

`useBlink` runs an async blink loop and schedules the next blink with `setTimeout`. The cleanup only clears the most recent timer:

```ts
let t: ReturnType<typeof setTimeout>;
const blink = async () => {
  await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
  if (Math.random() < 0.2) {
    await new Promise((r) => setTimeout(r, 140));
    await animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
  }
  schedule(); // runs unconditionally after the awaits
};
const schedule = () => {
  t = setTimeout(blink, 3000 + Math.random() * 3000);
};
schedule();
return () => clearTimeout(t);
```

### Scenario A — `enabled` flips to false mid-blink

`Rig.tsx:45` defines `useLayers = render === 'rig' && (pose === 'idle' || pose === 'talk')`. `useBlink(useLayers)` therefore disables blinking whenever a `happy`, `think`, `point`, or `sleep` pose is shown.

If `enabled` becomes false while `blink()` is awaiting `animate` or the 140 ms double-blink delay:

1. React runs the previous effect cleanup: `clearTimeout(t)`.
2. React runs the new effect body: `if (!enabled) { lid.set(0); return; }` — this branch registers **no cleanup**.
3. The in-flight `blink()` resumes and calls `schedule()` unconditionally, creating a new timer that nothing tracks.
4. That timer fires `blink()` again, which animates the (now hidden or unrendered) eyelid and schedules again — a self-sustaining loop while blinking is disabled.

Switching back to `idle`/`talk` starts another loop, so repeated pose changes can accumulate independent loops.

### Scenario B — unmount mid-blink

The same race occurs on unmount: cleanup clears the current timer, but the pending `await` resumes and schedules a new timer after the component is gone.

## Technical explanation

- The async continuation has no cancellation guard; `clearTimeout` only cancels a timer that currently exists.
- `schedule()` is called after every `await` without checking whether blinking is still enabled or the effect is still alive.
- The 140 ms `new Promise((r) => setTimeout(r, 140))` is not tracked, so it cannot be cleared by cleanup.
- Animation controls returned by `animate` are awaited and never stopped.

## User-facing impact

- Leaked timers and animations keep running after blinking is disabled or the rig unmounts, consuming CPU and waking the event loop.
- If the loop keeps animating a MotionValue used by a later mount, multiple loops can fight over the eyelid value.
- Tests using fake timers can observe pending timers after unmount and become flaky.
- The leak is gradual; a long session with many pose changes can accumulate work.

## Recommended fix

Add a cancellation flag and make both the scheduling and the waits cancellable:

```ts
let cancelled = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let inner: ReturnType<typeof setTimeout> | undefined;

const blink = async () => {
  const ctrl = animate(lid, [0, 1, 0], { duration: 0.12, ease: 'easeInOut' });
  await ctrl;
  if (cancelled) return;
  if (Math.random() < 0.2) {
    await new Promise<void>((r) => { inner = setTimeout(r, 140); });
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
  if (inner) clearTimeout(inner);
};
```

Also consider stopping the animation control if `animate` exposes a cancel/stop handle, and reset `lid.set(0)` on teardown if a partially closed eyelid could be visible on remount.

## Suggested regression tests

- With fake timers, start blinking, toggle `enabled` to false mid-blink (mock `Math.random` to force the double-blink branch), then assert `vi.getTimerCount() === 0`.
- Unmount mid-blink and assert no timers remain and advancing time does not throw.
- Toggle `enabled` true → false → true repeatedly and assert only one loop is active.
- When `enabled` is false at mount, assert `lid` is `0` and no timer is scheduled.
- Confirm normal 3–6 s blinking and the 20% double blink still occur when enabled.

## Dependencies and related findings

- **CR-06** — Both findings concern work that should be gated by `useLayers`; a single render-mode cleanup pass can address both.
- **Overlap:** `docs/refactoring-review/03-useblink-timer-cleanup.md` (CC-03) documents the same leak on unmount. This review adds the `enabled`-toggle scenario, which is more frequent because pose changes disable blinking.
