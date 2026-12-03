# CR-11 — Stale Derived State: `restore.first` and `targetExists`

- **Finding ID:** CR-11
- **Severity:** Low
- **Priority:** P3 (implement `targetExists` with CR-02/CR-08)
- **Affected files:**
  - `mnemo/src/rules.ts:61` (`restore.first` condition)
  - `mnemo/src/rules.ts:62` (`restore.one` condition)
  - `mnemo/src/rules.ts:105-106` (signal consumption)
  - `mnemo/src/Mnemo.tsx:103-110` (restored signal derivation)
  - `mnemo/src/Mnemo.tsx:288-292` (`target`, `targetExists` memo, `lean`)
  - `mnemo/src/Mnemo.tsx:306` (`Highlight` mount)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

This finding covers two related "derived from an absolute snapshot value" problems.

### 11a — `restore.first` is skipped when restores are coalesced

`Mnemo` sets a single `restored` signal when the snapshot's restored count increases (`Mnemo.tsx:103-104`). The rule then checks the **current absolute count**:

```ts
'restore.first': (c) => has(c, 'restored') && c.snap.restored === 1,
'restore.one':   (c) => has(c, 'restored') && c.snap.restored > 1,
```

If the snapshot advances from `0` to `2` or more between two observations (two restorations completed before the next rules tick, or a batch update), the `restored` signal is present but `snap.restored === 1` is false. `restore.first` (priority 92, `once`) never fires; `restore.one` (priority 62) handles the event instead. The user's first-ever restoration therefore loses its dedicated message.

A related consequence of the shared signal: `consumedBy('milestone.*')` includes `'restored'` (`rules.ts:100-104`). If a milestone rule wins the same tick, it consumes the `restored` signal, so `restore.first` cannot fire afterward.

### 11b — `targetExists` is memoized only on the selector string

```ts
const target = m.bubble?.line.state === 'point' ? m.bubble.line.targetSelector ?? null : null;
const targetExists = useMemo(() => (target ? document.querySelector(target) !== null : false), [target]);
```

The memo depends only on the selector string. If the same point line stays visible while the DOM changes:

- **Target appears late:** the host mounts the route content after the line is chosen. The first evaluation finds nothing, `targetExists` stays `false`, and the pose falls back to `talk` (`Mnemo.tsx:291`) for the rest of the bubble. No highlight is shown.
- **Target disappears:** the memo stays `true` after the element is removed. The pose remains `point`, `leanToward` returns `0`, and `Highlight` mounts but finds no element (and keeps polling, per CR-08).
- **Target moves:** position is not re-derived for the lean; `lean` is computed during render via `leanToward` (`Mnemo.tsx:292`), which also reads layout during render.

## Technical explanation

- `restore.first` derives "first" from the current counter instead of from the transition. The event (`restored` signal) does not carry whether this was the first restoration, and the absolute count can advance past 1 before evaluation.
- The signal is a single boolean-ish entry in a map; it cannot represent "first" versus "later" once multiple changes coalesce.
- `targetExists` uses `useMemo` as a one-shot DOM lookup. React memoization is not a subscription: it will not recompute when the DOM mutates without a dependency change.
- `lean` is computed during render and calls `getBoundingClientRect()` twice (`Highlight.tsx:42-43`), mixing measurement with render (related to CC-04).

## User-facing impact

- The first-restoration message can be silently replaced by the generic "one more restored" line, weakening the narrative beat.
- A point line can remain in `talk` pose with no ring even though the target eventually exists, or remain `point` after the target is gone.
- The lean direction can be stale or zero, making the pointing animation aim incorrectly.
- No crash; this is a correctness/polish issue.

## Recommended fix

**For 11a**

- Encode the transition in the signal rather than re-deriving it from the absolute count, for example `restored.first` when `prev.restored === 0 && snap.restored > 0`, and `restored` for later ones.
- Or pass the previous count into `RuleContext` and evaluate `c.prevRestored === 0 && c.snap.restored > 0`.
- Give `restore.first` its own signal so a milestone cannot consume it via the shared `'restored'` entry. Update `CONSUMES` accordingly.
- Add a regression test for a `0 → 2` snapshot jump.

**For 11b**

- Replace the memo with a small hook that tracks target existence in state and updates on DOM changes and route/scene changes. Options:
  - `MutationObserver` on `document.body` (or a known container) filtered to the selector,
  - `IntersectionObserver`/`ResizeObserver` on the target,
  - a bounded rAF/interval re-check while a point line is active.
- Use the safe query helper from CR-02.
- Compute `lean` in a layout effect with state, not during render.
- Clean up observers when the line changes or the component unmounts.

## Suggested regression tests

- Rules: with `signals = { restored }`, a snapshot jump from `restored: 0` to `restored: 2` should still select `restore.first` (after the fix), not `restore.one`.
- Rules: a milestone and a first restoration in the same tick should not consume the first-restoration signal.
- Component: render a point line whose selector matches nothing, then insert the target; assert the pose becomes `point` and the highlight mounts.
- Component: render a point line with an existing target, then remove it; assert the pose falls back to `talk` and the highlight unmounts.
- Component: move the target and assert the lean direction updates.

## Dependencies and related findings

- **CR-02** — The safe query helper is shared by `targetExists`, `Highlight`, and `leanToward`.
- **CR-08** — `Highlight` already polls the DOM every frame; if that loop is retained, it could also report existence, but a subscription-based fix is preferred.
- **Overlap:** `docs/refactoring-review/04-dom-measurement-during-render.md` (CC-04) covers render-phase measurement and the `targetExists`/`lean` pattern.
