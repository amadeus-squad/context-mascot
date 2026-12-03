# CR-07 — Media-Query Store Resubscribes on Every Render

- **Finding ID:** CR-07
- **Severity:** Low
- **Priority:** P3
- **Affected files:**
  - `mnemo/src/Mnemo.tsx:36-42` (`subscribeMedia`, `getMedia`, `useMedia`)
  - `mnemo/src/Mnemo.tsx:55-56` (`reduced` and `small` media hooks)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

`useMedia` is implemented as:

```ts
const subscribeMedia = (q: string) => (cb: () => void) => {
  const mq = window.matchMedia?.(q);
  mq?.addEventListener('change', cb);
  return () => mq?.removeEventListener('change', cb);
};
const getMedia = (q: string) => () => window.matchMedia?.(q).matches ?? false;
const useMedia = (q: string) => useSyncExternalStore(subscribeMedia(q), getMedia(q), () => false);
```

`subscribeMedia(q)` and `getMedia(q)` are called during render and return **new function identities every time**. `useSyncExternalStore` compares the `subscribe` function by identity; when it changes, React tears down the old subscription and sets up a new one.

`Mnemo` re-renders at least twice per second because of the 500 ms clock (`setNow` at `Mnemo.tsx:177-180`), plus on every state change. Therefore the `matchMedia('(prefers-reduced-motion: reduce)')` and `matchMedia('(max-width: 640px)')` listeners are repeatedly removed and re-added.

## Technical explanation

- `useSyncExternalStore` treats the `subscribe` argument as a dependency. An unstable function defeats its memoization.
- The `getSnapshot` callback is also recreated each render (`getMedia(q)`), though it returns a boolean primitive, so React's `Object.is` comparison prevents an infinite render loop.
- The correct pattern is to keep `subscribe`/`getSnapshot` stable per query, for example with a module-level cache keyed by the query string, or `useMemo`/`useCallback`.

## User-facing impact

- Mostly invisible, but it adds unnecessary listener churn and work on every render.
- There is a small window during teardown/resubscribe where a media change could be missed; React re-reads the snapshot after subscribing, which mitigates it.
- It makes listener counts and profiling noisy, and contributes to the overall render cost alongside CR-04/CR-06/CR-08.

## Recommended fix

Stabilize the functions per query, for example:

```ts
const stores = new Map<string, { subscribe: (cb: () => void) => () => void; get: () => boolean }>();

function mediaStore(q: string) {
  let store = stores.get(q);
  if (!store) {
    store = {
      subscribe: (cb) => {
        const mq = window.matchMedia?.(q);
        mq?.addEventListener('change', cb);
        return () => mq?.removeEventListener('change', cb);
      },
      get: () => window.matchMedia?.(q).matches ?? false,
    };
    stores.set(q, store);
  }
  return store;
}

const useMedia = (q: string) => {
  const s = mediaStore(q);
  return useSyncExternalStore(s.subscribe, s.get, () => false);
};
```

Alternatively, wrap the returned callbacks with `useMemo` keyed on `q`.

## Suggested regression tests

- Spy on `window.matchMedia(...).addEventListener` / `removeEventListener`, render, advance the clock a few ticks, and assert no repeated resubscription for the same query.
- Assert the hook still updates when `matchMedia` fires a `change` event.
- Assert the server snapshot fallback returns `false`.

## Dependencies and related findings

- **CR-08** — Both are render-loop/churn issues in the overlay.
- **CR-04 / CR-06** — Contribute to the same general performance picture.
- No direct equivalent in `docs/refactoring-review/`.
