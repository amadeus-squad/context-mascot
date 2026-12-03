import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';
import { Mnemo } from '../src/Mnemo';

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('<Mnemo />', () => {
  it('is a French-labelled button and opens the menu without blocking the page', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT, total: 4, restored: 1 })} />);
    const btn = screen.getByRole('button', { name: /Cosette, gardienne des souvenirs \(25 % restaurés\)/ });
    fireEvent.click(btn);
    expect(screen.getByRole('menu', { name: 'Demander à Cosette' })).toBeTruthy();
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toContain('Qui es-tu ?');
  });

  it('greets in an aria-live region without moving focus', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT, total: 4 })} />);
    const before = document.activeElement;
    act(() => vi.advanceTimersByTime(4000));
    const live = document.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toMatch(/Je suis Cosette/);
    expect(document.activeElement).toBe(before);
  });

  it('M mutes (docked, sleeping) and wakes again; the choice is saved', () => {
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT, total: 4 })} />);
    act(() => { fireEvent.keyDown(window, { key: 'm' }); });
    expect(screen.getByRole('button', { name: /Cosette dort/ })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('mnemo.prefs')!).mode).toBe('off');
    act(() => { fireEvent.keyDown(window, { key: 'M' }); });
    expect(screen.getByRole('button', { name: /gardienne des souvenirs/ })).toBeTruthy();
  });

  it('ignores M while typing in a field', () => {
    render(<><input aria-label="champ" /><Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} /></>);
    fireEvent.keyDown(screen.getByLabelText('champ'), { key: 'm' });
    expect(screen.queryByRole('button', { name: /Cosette dort/ })).toBeNull();
  });
});
