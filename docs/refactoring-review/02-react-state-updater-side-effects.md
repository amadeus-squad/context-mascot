# CC-02 — Side Effects Inside React State Updaters

- **Finding ID:** CC-02
- **Severity:** High
- **Priority:** P1 (small, isolated correctness improvement)
- **Affected files:** `mnemo/src/Mnemo.tsx` (lines 66–77)
- **Related:** `mnemo/src/prefs.ts`

## Current problem

Preference persistence is performed *inside* `setPrefs` updater functions:

```ts
// lines 66–72
useEffect(() => {
  setPrefs((p) => {
    const next = { ...p, mode: m.mode, snoozeUntil: m.snoozeUntil };
    savePrefs(next);          // side effect inside updater
    return next;
  });
}, [m.mode, m.snoozeUntil]);

// lines 73–77
const setVoice = (voice: boolean) => setPrefs((p) => {
  const next = { ...p, voice };
  savePrefs(next);            // side effect inside updater
  return next;
});
```

There are also two separate write paths (`useEffect` and `setVoice`), each re-implementing the
"merge and persist" sequence.

## Relevant principle

- **Purity:** state updater functions must be pure. React may call them more than once, may call
  them during development StrictMode double invocation, or may discard a result.
- **Single source of truth / DRY:** persistence should have one owner, not two duplicated paths.
- **Explicit dependencies:** persistence belongs in an effect keyed on the value being persisted.

## Why it matters

- **Double writes:** in React StrictMode (development), updaters are intentionally invoked twice,
  which can call `savePrefs` twice for one logical change.
- **Writes for discarded state:** React may call an updater and not commit its result; the side
  effect would still have run, persisting a value React never used.
- **Hidden ordering:** merging machine state and preferences inside the updater mixes two concerns
  and makes it hard to see when the storage write happens.
- **Duplicated logic:** adding a new persisted field requires updating more than one place.

## Recommended solution

Make persistence a single effect that reacts to the committed `prefs` value, and keep state updates
pure:

```ts
// Single persistence owner
useEffect(() => {
  savePrefs(prefs);
}, [prefs]);

// Pure updates only
useEffect(() => {
  setPrefs((p) => ({ ...p, mode: m.mode, snoozeUntil: m.snoozeUntil }));
}, [m.mode, m.snoozeUntil]);

const setVoice = (voice: boolean) => setPrefs((p) => ({ ...p, voice }));
```

If a single helper is preferred:

```ts
const updatePrefs = (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }));
```

and let the `useEffect` above persist. Optionally, avoid writing on the initial mount if an
unconditional first write is undesirable (guard with a `useRef` "hydrated" flag), but note that
writing identical data to `localStorage` is idempotent.

## Potential risks

- **Write timing:** persisting from an effect runs after commit, not synchronously. This is the
  correct place for persistence and should not change observable behavior.
- **Initial mount write:** the effect writes once on mount. If that is considered noise, add a
  skip-first guard, but keep it explicit.
- **Quota/blocked storage:** `savePrefs` already swallows failures, so the behavior remains tolerant.

## Suggested tests

- Existing: `mnemo/tests/prefs.test.ts` covers storage round-trips and corrupt data.
- Add a component test asserting that changing voice or mode persists exactly one JSON payload:
  - render `<Mnemo />`, toggle voice in settings, assert `localStorage.getItem('mnemo.prefs')`
    contains the expected `voice` value.
  - toggle mute via `M`, assert persisted `mode` is `off`, then toggle again and assert restoration.
- Add a StrictMode render test (wrap in `<StrictMode>`) asserting no duplicate/corrupt writes
  (for example by spying on `Storage.prototype.setItem` call count).
