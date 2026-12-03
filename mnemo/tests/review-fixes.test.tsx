/** Regression tests for docs/code-review CR-05, CR-10 and CR-11a. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';
import { LINES, lineSchema } from '../src/content';
import { Mnemo } from '../src/Mnemo';
import { emptyMemory, pickSpontaneous, type RuleContext, type Signal } from '../src/rules';

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mascot = () => screen.getByRole('button', { name: /Cosette/ });
const openSettings = () => {
  fireEvent.click(mascot());
  fireEvent.click(screen.getByRole('menuitem', { name: 'Réglages…' }));
};

describe('focus (CR-05)', () => {
  it('Tab out of the menu closes it and returns focus to Cosette', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} />);
    fireEvent.click(mascot());
    const first = screen.getAllByRole('menuitem')[0]!;
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(mascot());
  });

  it.each([['Muet'], ['Sieste']])('choosing « %s » closes Settings and returns focus to Cosette', (label) => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} />);
    openSettings();
    const radio = screen.getByRole('radio', { name: new RegExp(label) });
    radio.focus();
    fireEvent.click(radio);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(mascot());
  });

  it('Escape still returns focus to Cosette', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} />);
    openSettings();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(mascot());
  });
});

describe('navigate action (CR-10)', () => {
  const line = (to: string) => ({ id: 'x', trigger: 't', state: 'talk', text: 'Salut', action: { label: 'Aller', do: { type: 'navigate', to } } });
  it.each(['/', '/archive', '/room/2012?x=1#y'])('accepts the same-origin path %s', (to) => {
    expect(lineSchema.safeParse(line(to)).success).toBe(true);
  });
  it.each(['//evil.example/landing', '/\\evil.example', '///evil.example', 'https://evil.example', 'archive'])('rejects %s', (to) => {
    expect(lineSchema.safeParse(line(to)).success).toBe(false);
  });
});

describe('first restoration (CR-11a)', () => {
  const ctx = (restored: number, signals: Signal[]): RuleContext => ({
    snap: { ...EMPTY_SNAPSHOT, act: 'archive', scene: 'room', total: 40, restored },
    now: 100_000, idleMs: 5_000, sceneMs: 1_000, routeMs: 20_000, detailMs: 0,
    signals: new Map(signals.map((s) => [s, 99_000])), backAndForth: false, lowFps: false,
  });

  it('a 0 → 2 jump still gets the first-restoration line', () => {
    expect(pickSpontaneous(ctx(2, ['restored', 'restored.first']), emptyMemory())?.trigger).toBe('restore.first');
  });
  it('later restorations use restore.one', () => {
    expect(pickSpontaneous(ctx(3, ['restored']), emptyMemory())?.trigger).toBe('restore.one');
  });

  it('end to end: the host jumps from 0 to 2 restored before the next tick', () => {
    vi.useFakeTimers();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
    const adapter = createMemoryAdapter({ ...EMPTY_SNAPSHOT, act: 'archive', scene: 'room', total: 40 });
    render(<Mnemo adapter={adapter} forceRender="static" />);
    act(() => adapter.set({ restored: 2 }));
    act(() => vi.advanceTimersByTime(3500));
    const first = LINES.find((l) => l.trigger === 'restore.first')!;
    expect(document.querySelector('[aria-live]')?.textContent).toBe(first.text);
  });
});

describe('preferences (CC-02)', () => {
  it('mode and voice changes are persisted once committed', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} />);
    openSettings();
    fireEvent.click(screen.getByRole('checkbox', { name: /Voix/ }));
    expect(JSON.parse(localStorage.getItem('mnemo.prefs')!).voice).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Discret/ }));
    expect(JSON.parse(localStorage.getItem('mnemo.prefs')!)).toMatchObject({ mode: 'quiet', voice: true });
  });
});
