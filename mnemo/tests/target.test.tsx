import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';
import { LINES } from '../src/content';
import { Mnemo } from '../src/Mnemo';
import { querySafe, useTarget } from '../src/ui/Highlight';

const box = (x: number, w = 80) => ({ x, y: 10, left: x, top: 10, width: w, height: 30, right: x + w, bottom: 40, toJSON() {} }) as DOMRect;

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('target lookup (CR-02, CR-08, CR-11b)', () => {
  it('querySafe: valid selector finds, invalid selector returns null instead of throwing', () => {
    document.body.innerHTML = '<a id="x"></a>';
    expect(querySafe('#x')).not.toBeNull();
    expect(() => querySafe('a[')).not.toThrow();
    expect(querySafe('a[')).toBeNull();
    expect(querySafe('#1')).toBeNull();
  });

  it('every bundled targetSelector parses', () => {
    for (const l of LINES) if (l.targetSelector) expect(() => document.querySelector(l.targetSelector!), l.id).not.toThrow();
  });

  it('a point line with an invalid selector renders, falls back to talk, no highlight', () => {
    const point = LINES.find((l) => l.state === 'point')!;
    vi.spyOn(LINES as Array<typeof point>, 'find').mockReturnValueOnce({ ...point, targetSelector: 'a[' });
    expect(() => render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} say={{ lineId: point.id, nonce: 1 }} />)).not.toThrow();
    expect(document.querySelector('[data-mnemo-pose]')?.getAttribute('data-mnemo-pose')).toBe('talk');
    expect(document.querySelector('[aria-live]')?.textContent).toBe(point.text);
    expect(document.querySelector('.mnemo-highlight')).toBeNull();
    vi.restoreAllMocks();
  });

  it('tracks a target that appears late, then disappears, without polling every frame', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const from = { current: document.createElement('div') };
    from.current.getBoundingClientRect = () => box(600);
    const { result } = renderHook(() => useTarget('#late', from));
    expect(result.current.rect).toBeNull();

    const el = document.createElement('button');
    el.id = 'late';
    el.getBoundingClientRect = () => box(100);
    await act(async () => {
      document.body.append(el);
      await new Promise((r) => setTimeout(r, 40)); // mutation → one frame
    });
    expect(result.current.rect?.left).toBe(100);
    expect(result.current.lean).toBeLessThan(0); // target is to the left

    const calls = raf.mock.calls.length;
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(raf.mock.calls.length).toBe(calls); // idle page: no frame loop

    await act(async () => {
      el.remove();
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(result.current.rect).toBeNull();
    expect(result.current.lean).toBe(0);
  });
});
