# CR-01 — Voice Playback Can Leave `speaking: true`, Disabling Auto-Dismiss

- **Finding ID:** CR-01
- **Severity:** High
- **Priority:** P1
- **Affected files:**
  - `mnemo/src/voice/useVoice.ts:32-54` (`tick` 32-40, `onplay` 41-44, `onended` 45-48, `play()` catch 49-54), cleanup 58-64
  - `mnemo/src/Mnemo.tsx:194-203` (`voiceLine` 194-195, auto-hide effect 198-203)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

Voice is enabled in Settings and a static line with a recorded voice plays. There are two independent ways for the hook state to become permanently `speaking: true`:

### Path A — `ended` / animation-frame race

1. During playback, `tick` runs on an animation frame and schedules the next frame (`useVoice.ts:39`).
2. Audio reaches its end. The browser queues the final pending `requestAnimationFrame` callback and the `ended` event.
3. `onended` runs first and sets `{ viseme: null, speaking: false }` (`useVoice.ts:45-48`).
4. The pending `tick` then runs. It checks only `cancelled` (`useVoice.ts:33`), not `audio.ended`, so it enters the `if (sync)` branch, computes the viseme at the end of the clip, and calls `setState(... { viseme: 0, speaking: true })` (`useVoice.ts:37`).
5. The final `if (!audio.paused && !audio.ended)` check is false, so no further frame is scheduled. The state stays `{ viseme: 0, speaking: true }`.

If the ordering is reversed (`tick` before `onended`), `onended` corrects the state. The bug therefore appears intermittently, approximately depending on event ordering.

### Path B — media error after `play()` resolves

`audio.play()` can resolve successfully and then the media can error later (network drop, decode error, source aborted). There is no `onerror` handler. `onplay` has already set `speaking: true` (`useVoice.ts:41-44`); the rAF loop stops because the element is paused/ended, and nothing resets the state.

## Technical explanation

`useVoice` maintains local `VoiceState = { viseme, speaking }`. `speaking` becomes true in two places: `onplay` and each `tick`. It becomes false only in `onended`, the `play()` catch, and effect cleanup.

- `tick` updates state without checking whether playback has ended. The cancellation flag only covers effect teardown, not natural termination.
- `onended` does not cancel the pending animation frame. Even if it did, the ordering is not guaranteed.
- There is no `onerror`/`onabort`/`onstalled` handling after playback has started.
- `Mnemo.tsx:199` gates auto-hide on `voice.speaking`:

  ```ts
  if (!m.bubble || hold || voice.speaking) return;
  ```

  A stuck-true `speaking` therefore prevents the dismiss timer from ever being scheduled.

## User-facing impact

- The speech bubble never auto-dismisses; the user must click OK or navigate away.
- The mascot appears to be stuck in a speaking state (mouth may animate or freeze depending on the viseme).
- The reading-time/auto-hide feature is silently broken for voiced lines. Subsequent bubbles can appear only after the user manually dismisses the stuck one.
- The issue is intermittent on natural end and permanent on a mid-playback media error.

## Recommended fix

1. In `tick`, bail before updating state when playback is no longer active:

   ```ts
   if (cancelled || audio.ended || audio.paused) return;
   ```

2. In `onended`, cancel the pending frame before setting terminal state:

   ```ts
   audio.onended = () => {
     cancelAnimationFrame(raf);
     setState({ viseme: null, speaking: false });
     endRef.current();
   };
   ```

3. Add an `onerror` handler that performs the same terminal reset (and calls `endRef.current()` at most once). Consider a single `finish()` helper to avoid double dispatch.
4. Remove `onplay`/`onended`/`onerror` handlers in cleanup.
5. Replace `audio.src = ''` in cleanup with `audio.removeAttribute('src'); audio.load();` to avoid resolving to the current page URL in some browsers.

## Suggested regression tests

- Mock `Audio` and `requestAnimationFrame`. Simulate `ended` firing **before** the pending `tick`; assert the final state is `{ viseme: null, speaking: false }` and that the auto-hide timer is scheduled.
- Simulate `ended` firing **after** the pending `tick`; assert the same terminal state.
- Simulate a media `error` after `play()` resolves; assert `speaking` returns to false and `onEnd` is invoked once.
- Simulate autoplay rejection (`play()` rejects); assert state resets and no frame loop continues.
- Unmount or change line during playback; assert handlers are removed, no frame is scheduled, and no state update leaks after teardown.

## Dependencies and related findings

- **CR-09** — The machine's `m.speaking` is never set true. The auto-hide path uses the hook-local `voice.speaking`, so CR-01 is about the hook, not the machine. If `m.speaking` is later wired up, keep the terminal-reset logic consistent.
- **CR-06** — Mouth rendering depends on `voice.viseme`/`voice.speaking`; a stuck speaking state also affects the mouth selection path.
- No direct equivalent in `docs/refactoring-review/`. The closest clean-code item is CC-03 (`useBlink`), which is a different hook.
