# CR-05 — Focus Is Dropped When Menu or Settings Close Programmatically

- **Finding ID:** CR-05
- **Severity:** Medium
- **Priority:** P2
- **Affected files:**
  - `mnemo/src/ui/Menu.tsx:33-35` (`Tab` calls `onClose()`)
  - `mnemo/src/Mnemo.tsx:323-334` (Menu `onClose`; Settings `onClose`)
  - `mnemo/src/Mnemo.tsx:259-268` (Escape path: correct reference behavior)
  - `mnemo/src/machine.ts:70-72` (`quiet()` clears `settingsOpen`)
  - `mnemo/src/machine.ts:86-89` (`SET_MODE off` and `SNOOZE` use `quiet()`)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

### Scenario A — Tab out of the menu

1. The user clicks/focuses the mascot; focus moves into the menu (`Menu.tsx:17-19`).
2. The user presses `Tab`.
3. `Menu.onKey` calls `onClose()` (`Menu.tsx:33-35`). In `Mnemo.tsx:324`, `onClose` only dispatches `{ type: 'MENU', open: false }`.
4. The menu unmounts while a `role="menuitem"` button has focus. The focused element is removed from the DOM, so focus falls back to `<body>` (or is lost), not to the mascot button.
5. The user must restart keyboard navigation from the top of the page.

### Scenario B — Choosing "Muet" or "Sieste" in Settings

1. The user opens Settings; focus moves to the first input (`Menu.tsx:64-66`).
2. The user selects the "Muet" radio (`onMode('off')`) or the "Sieste" radio (`onSnooze()`).
3. `SET_MODE off` and `SNOOZE` both return `{ ...quiet(s), ... }`, and `quiet()` clears `settingsOpen` (`machine.ts:70-72`, 86-89).
4. The Settings dialog unmounts while focus is on the radio input; focus is lost to `<body>`.

The Escape path already handles this correctly: `Mnemo.tsx:259-268` and the Settings close handler at `Mnemo.tsx:331-334` call `buttonRef.current?.focus()`. The programmatic close paths do not.

## Technical explanation

- Removing a focused element from the DOM does not automatically move focus to a sensible sibling; without an explicit `focus()` call, focus typically resets to `document.body`.
- `Menu` treats `Tab` as "close" instead of allowing the browser's natural tab order to continue. This is a design choice, but it must restore focus if it removes the focused element.
- Settings closes as a side effect of the reducer (`quiet()`), not through its own `onClose` callback, so the existing focus-restoring `onClose` is bypassed.

## User-facing impact

- Keyboard and screen-reader users lose their position and focus context.
- The behavior is inconsistent: Escape returns focus to the mascot, but Tab and mute/snooze do not.
- Selecting a setting disorients the user and forces extra navigation to continue.

## Recommended fix

1. **Menu Tab:** either:
   - do not close on `Tab` (let focus move naturally; close on outside click/Escape), or
   - close and refocus the mascot button (`buttonRef.current?.focus()`), matching the Escape path.
2. **Settings programmatic close:** when mute/snooze closes the dialog, restore focus to the mascot button. This can be done by:
   - not clearing `settingsOpen` in `quiet()` for these actions and letting the user close manually, or
   - having `Mnemo` detect the settings `open → false` transition and refocus the mascot button (for example in an effect that runs on `m.settingsOpen`), or
   - routing mute/snooze through a handler in `Mnemo` that dispatches and then refocuses.
3. Keep the existing Escape behavior as the reference.

## Suggested regression tests

- Render, open the menu, focus the first item, press `Tab`; assert either the menu stays open with focus moved, or focus returns to the mascot button.
- Open Settings, focus the "Muet" radio, activate it; assert focus returns to the mascot button (or the dialog stays open).
- Repeat for "Sieste".
- Verify Escape from menu/settings still returns focus to the mascot button.

## Dependencies and related findings

- No hard dependency on other findings. CR-05 is purely an accessibility/focus-management issue.
- The correct reference behavior lives in `Mnemo.tsx:259-268` (Escape) and `Mnemo.tsx:331-334` (Settings close).
- No direct equivalent in `docs/refactoring-review/`.
