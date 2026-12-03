# CR-04 — Low-FPS Probe Counts Hidden-Tab Time, Producing a False Low-FPS Result

- **Finding ID:** CR-04
- **Severity:** Medium
- **Priority:** P2
- **Affected files:**
  - `mnemo/src/Mnemo.tsx:137-152` (low-FPS probe effect)
  - Related: `mnemo/content/rules.json:178` (`perf.light` rule, priority 20, `once: true`)
  - Related: `mnemo/src/rules.ts:92` (`perf.light` condition)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

The probe waits 4 seconds after mount, then counts animation frames for 3 seconds:

```ts
useEffect(() => {
  if (render !== 'rig') return;
  let frames = 0;
  let raf = 0;
  const start = performance.now();
  const step = (t: number) => {
    frames++;
    if (t - start < 3000) raf = requestAnimationFrame(step);
    else if ((frames * 1000) / (t - start) < 40) setLowFps(true);
  };
  const delay = setTimeout(() => (raf = requestAnimationFrame(step)), 4000);
  return () => {
    clearTimeout(delay);
    cancelAnimationFrame(raf);
  };
}, [render]);
```

1. The user loads the page and switches to another tab during the 4-second wait or the 3-second sample.
2. The browser pauses `requestAnimationFrame` callbacks while the tab is hidden.
3. The user returns. The first resumed callback sees a very large `t - start` (for example 8–60 seconds) with only the frames counted before hiding (for example 5–30).
4. `(frames * 1000) / (t - start)` is far below 40, so `setLowFps(true)` runs.
5. On the next rules tick, the `perf.light` condition (`lowFps && snap.renderMode === 'full'`) matches, and the mascot offers/activates the light render mode.

## Technical explanation

- `frames` counts only callbacks that actually run, but the divisor `t - start` includes wall-clock time during which the tab was hidden and no frames could run.
- `requestAnimationFrame` is throttled or suspended in background tabs, so the ratio is not a valid FPS measurement across visibility changes.
- `lowFps` is never reset to `false`; once a false positive occurs, the condition remains true for the rest of the session (`perf.light` is `once`, so it fires at most once, but the flag is still permanently wrong).
- The probe only runs when `render === 'rig'`, so it is specifically the "full" mode being evaluated.

## User-facing impact

- A healthy machine is misclassified as low-performance, and the mascot recommends switching to the light rendering mode.
- If the host implements the `perf.light` action, users can be downgraded to a less expressive experience for no reason.
- The recommendation is effectively permanent for the session because `lowFps` never resets.

## Recommended fix

Make the measurement ignore time when the tab is not visible:

1. Guard the probe with `document.visibilityState === 'visible'`.
2. Listen for `visibilitychange`; on hidden, stop the frame loop and discard the current measurement; on visible, restart with a fresh `start` and `frames = 0`.
3. Alternatively, compute FPS from deltas between consecutive frames and discard gaps larger than a threshold (for example 500 ms), rather than dividing total frames by total elapsed wall time.
4. Consider resetting `lowFps` when `render` changes, so a later full-mode session can be re-evaluated (note that `perf.light` is `once`, so this mainly keeps state accurate).

## Suggested regression tests

- Simulate `visibilityState === 'hidden'` during the probe, then `visible`; advance time and assert `lowFps` stays false.
- Simulate a normal visible run at 60 fps and assert `lowFps` stays false.
- Simulate a genuinely slow visible run (frame deltas > ~25 ms consistently) and assert `lowFps` becomes true.
- Assert the probe does not run when `render !== 'rig'`.

## Dependencies and related findings

- **CR-06 / CR-07 / CR-08** — Other performance findings that affect the same "light mode" goal. CR-04 is about measurement correctness rather than rendering cost.
- **CR-11** — Deriving state from absolute sampled values; both findings are about measurement/derivation that can become stale or misleading.
- No direct equivalent in `docs/refactoring-review/`; the clean-code review did not cover the probe logic.
