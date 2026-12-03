# CR-09 — `m.speaking` Machine State Is Never True (Dead Wiring)

- **Finding ID:** CR-09
- **Severity:** Low
- **Priority:** P3
- **Affected files:**
  - `mnemo/src/machine.ts:35` (`speaking` field)
  - `mnemo/src/machine.ts:49` (`SPEAKING` event)
  - `mnemo/src/machine.ts:63` (initial value)
  - `mnemo/src/machine.ts:70-72` (`quiet()` resets it)
  - `mnemo/src/machine.ts:84` (`DISMISS` resets it)
  - `mnemo/src/machine.ts:101-102` (`SPEAKING` reducer case)
  - `mnemo/src/Mnemo.tsx:195` (the only dispatch: `SPEAKING` with `on: false`)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

1. Voice is enabled and a static line plays. The hook-local `voice.speaking` becomes true (`useVoice.ts:42`).
2. Nothing dispatches `{ type: 'SPEAKING', on: true }`. The only `SPEAKING` dispatch in the module is the end callback at `Mnemo.tsx:195`, which sends `on: false`.
3. Therefore `m.speaking` stays `false` for the entire session.
4. `m.speaking` is never read by any component (the only `speaking` read is `voice.speaking` at `Mnemo.tsx:199,203`).

The field and event exist, and the reducer handles them, but no production path ever sets the state to true.

## Technical explanation

- `useVoice` only exposes an `onEnd` callback. It does not notify when playback starts, so `Mnemo` has no "voice started" signal to dispatch.
- The reducer supports `SPEAKING` and `quiet()`/`DISMISS` clear the flag, which makes the state look wired.
- Because no code consumes `m.speaking`, the dead wiring is currently invisible. It becomes a bug as soon as a rule, animation, or UI reads it (for example to pause spontaneous messages or to drive the mouth from the machine).

## User-facing impact

- No visible impact today: auto-dismiss correctly uses `voice.speaking`.
- Risk: future code that trusts `m.speaking` will silently believe Mnémo is never speaking, producing wrong behavior that is hard to trace.
- It also gives a misleading impression that the machine owns speaking state during review and testing.

## Recommended fix

Choose one source of truth and make it explicit:

**Option A — machine owns speaking state**

- Add an `onStart` callback to `useVoice` (or dispatch from an effect when `voice.speaking` transitions to true).
- Dispatch `{ type: 'SPEAKING', on: true }` on start and `on: false` on end/error/cancel.
- Keep `quiet()`/`DISMISS` resets as a safety net.
- Use `m.speaking` (or a deliberate combination with `voice.viseme`) anywhere speaking state is needed.

**Option B — keep speaking state hook-local**

- Remove the `speaking` field, the `SPEAKING` event, the reducer case, and the resets from `machine.ts`.
- Drop the `SPEAKING` dispatch in `Mnemo.tsx:195`.
- Document that voice state is owned by `useVoice`.

Either option is fine; the current hybrid is the problem.

## Suggested regression tests

- If Option A is chosen: mock `Audio`, play a line, assert `m.speaking` is true during playback and false after `ended`, error, autoplay rejection, and unmount.
- Assert `DISMISS`, `SET_MODE off`, and `SNOOZE` clear speaking state.
- If Option B is chosen: no machine test is needed; instead assert the hook's `speaking` lifecycle (covered by CR-01 tests).
- Add a reducer test for `SPEAKING` on/off only if the event remains part of the public state machine.

## Dependencies and related findings

- **CR-01** — The hook-local `speaking` can get stuck; if Option A is implemented, the terminal-reset logic from CR-01 must be shared with the machine dispatch.
- **CR-06** — Mouth rendering currently reads `voice.viseme`/`voice.speaking`; a future move to `m.speaking` must keep mouth behavior consistent.
- No direct equivalent in `docs/refactoring-review/`.
