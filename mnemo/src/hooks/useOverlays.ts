/** Keyboard (M mute/wake, Escape close), outside-click close, and bubble auto-hide. */
import { useEffect, type Dispatch, type RefObject } from 'react';
import type { MachineEvent, MachineState } from '../machine';

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function useOverlayKeys(m: MachineState, dispatch: Dispatch<MachineEvent>, refocus: () => void) {
  const { settingsOpen, menuOpen, bubble, pending } = m;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'm' || e.key === 'M') && !isEditable(e.target)) {
        dispatch({ type: 'TOGGLE_MUTE', now: Date.now() });
      } else if (e.key === 'Escape') {
        if (settingsOpen) {
          dispatch({ type: 'SETTINGS', open: false });
          refocus();
        } else if (menuOpen) {
          dispatch({ type: 'MENU', open: false });
          refocus();
        } else if (bubble || pending) {
          dispatch({ type: 'DISMISS' });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, menuOpen, bubble, pending, dispatch, refocus]);
}

/** Close menu / settings on a click outside Mnémo (never prevents the click itself). */
export function useOutsideClose(open: boolean, root: RefObject<HTMLElement | null>, dispatch: Dispatch<MachineEvent>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node)) return;
      dispatch({ type: 'MENU', open: false });
      dispatch({ type: 'SETTINGS', open: false });
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open, root, dispatch]);
}

export const READ_MS = { spontaneous: 6500, answer: 9000, perChar: 75 } as const;

/** Dismiss the bubble after its reading time, unless paused (hovered/focused or the voice is playing). */
export function useAutoHide(bubble: MachineState['bubble'], paused: boolean, dispatch: Dispatch<MachineEvent>) {
  useEffect(() => {
    if (!bubble || paused) return;
    const ms = Math.max(bubble.spontaneous ? READ_MS.spontaneous : READ_MS.answer, bubble.text.length * READ_MS.perChar);
    const id = setTimeout(() => dispatch({ type: 'DISMISS' }), ms);
    return () => clearTimeout(id);
  }, [bubble, paused, dispatch]);
}
