# CR-08 — `Highlight` Reads Layout Every Animation Frame Indefinitely

- **Finding ID:** CR-08
- **Severity:** Low
- **Priority:** P3 (implement together with CR-02)
- **Affected files:**
  - `mnemo/src/ui/Highlight.tsx:9-28` (measurement effect)
  - `mnemo/src/ui/Highlight.tsx:15-20` (per-frame `querySelector` + `getBoundingClientRect`)
  - `mnemo/src/ui/Highlight.tsx:21-26` (unconditional `requestAnimationFrame` loop)
  - `mnemo/src/Mnemo.tsx:306` (mounts `Highlight` while a point target exists)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

1. A `point` line is shown and its target exists, so `Mnemo` mounts `<Highlight selector={target} … />` (`Mnemo.tsx:306`).
2. `Highlight` starts its loop immediately and never stops until the selector changes or the component unmounts.
3. On every animation frame it runs `document.querySelector(selector)` and `el.getBoundingClientRect()` (`Highlight.tsx:15-17`).
4. The target is static and the page is idle, yet the loop continues at display refresh rate (typically 60 Hz) for as long as the line stays visible.
5. If the target is removed, `querySelector` returns `null` and the loop still runs, repeatedly calling `setRect(null)`.
6. In `static`/`images` mode, `still` only changes the CSS class; the measurement loop still runs at full rate.

The equality check inside `setRect` (`Highlight.tsx:18-19`) prevents a React re-render when the rect is unchanged, but it does **not** prevent the forced layout read.

## Technical explanation

- `getBoundingClientRect()` is a layout-dependent read. Calling it every frame forces the browser to flush pending style/layout work on each frame, even when nothing changed.
- The loop has no visibility, intersection, or scroll-state guard. It also ignores `prefers-reduced-motion` and the `still` prop.
- The effect is event-free: it polls instead of reacting to `scroll`, `resize`, `ResizeObserver`, `IntersectionObserver`, or `MutationObserver`.
- The loop only cancels the latest frame id on cleanup (`Highlight.tsx:27`). That is correct for a single loop, but there is no mechanism to pause and resume it.
- If the selector is invalid, `querySelector` throws inside the frame callback, producing a recurring exception (related to CR-02).

## User-facing impact

- Continuous main-thread and layout work while a ring is displayed, including when the page is visually idle.
- On complex host pages this can measurably lower frame rate and battery life.
- The extra work can contribute to the low-FPS measurement in CR-04, potentially triggering an unnecessary light-mode recommendation.
- Errors from invalid selectors recur every frame instead of failing once.

## Recommended fix

Make measurement event-driven or at least bounded:

1. Measure once when the selector mounts or changes.
2. Re-measure on `scroll` (passive, capture), `resize`, and when the target's size changes (`ResizeObserver` on the target). Position changes caused by siblings are not covered by `ResizeObserver` alone; consider a `MutationObserver` on the target's ancestors or a short rAF burst after known layout changes.
3. Throttle any rAF work to a single pending frame (schedule one frame per scroll/resize burst, not an infinite loop).
4. Stop measuring when the target is not visible (`IntersectionObserver`) and when `still`/reduced motion is active.
5. Use the safe query helper from CR-02, and clear all listeners/observers in cleanup.
6. Keep the equality check so unchanged rects do not re-render.

## Suggested regression tests

- With mocked `requestAnimationFrame` and a spy on `getBoundingClientRect`, render `Highlight` and advance several frames; assert the rect is measured once (or once per scheduled event), not once per frame.
- Fire `scroll`/`resize` and assert a bounded number of measurements.
- Remove the target from the DOM and assert the ring disappears and measurement stops or becomes idle.
- Render with `still` and assert no continuous loop is scheduled.
- Render with an invalid selector and assert no exception escapes and no ring is rendered.

## Dependencies and related findings

- **CR-02** — Both touch the same `document.querySelector` calls; fix them together with one safe helper.
- **CR-11** — Target existence is memoized separately from `Highlight`'s live query; the two can disagree.
- **CR-04 / CR-06 / CR-07** — Other performance findings; CR-08 is the most continuous source of per-frame work.
- **Overlap:** `docs/refactoring-review/04-dom-measurement-during-render.md` (CC-04) discusses measurement placement and render purity. CR-08 focuses on the unbounded polling loop.
