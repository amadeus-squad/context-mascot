import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';
import { LOW_FPS, useLowFps, useMedia } from '../src/env';
import { LINES } from '../src/content';
import { Mnemo } from '../src/Mnemo';
import { useBlink } from '../src/rig/hooks';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useBlink (CR-03)', () => {
  beforeEach(() => vi.useFakeTimers());

  it('disabling mid double-blink leaves no timer behind', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1); // force the double blink
    const { rerender } = renderHook(({ on }) => useBlink(on), { initialProps: { on: true } });
    await act(async () => { await vi.advanceTimersByTimeAsync(3400); }); // first blink starts
    rerender({ on: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('unmount mid-blink leaves no timer behind; toggling keeps a single loop', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const { rerender, unmount } = renderHook(({ on }) => useBlink(on), { initialProps: { on: true } });
    for (let i = 0; i < 3; i++) {
      rerender({ on: false });
      rerender({ on: true });
    }
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(3400); });
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('mouth loop (CR-06)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  it('a talk bubble in static (reduced motion) mode starts no 5.5 Hz interval', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
    const interval = vi.spyOn(globalThis, 'setInterval');
    const talk = LINES.find((l) => l.state === 'talk')!;
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} forceRender="static" say={{ lineId: talk.id, nonce: 1 }} />);
    act(() => vi.advanceTimersByTime(1000));
    const delays = interval.mock.calls.map((c) => c[1]);
    expect(delays).not.toContain(1000 / 5.5);
  });

  it('…but does in full rig mode', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
    const interval = vi.spyOn(globalThis, 'setInterval');
    const talk = LINES.find((l) => l.state === 'talk')!;
    render(<Mnemo adapter={createMemoryAdapter({ ...EMPTY_SNAPSHOT })} forceRender="rig" say={{ lineId: talk.id, nonce: 1 }} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(interval.mock.calls.map((c) => c[1])).toContain(1000 / 5.5);
  });
});

describe('useLowFps (CR-04)', () => {
  let frames: FrameRequestCallback[] = [];
  let clock = 0;
  const frame = (dt: number) => {
    clock += dt;
    const f = frames;
    frames = [];
    act(() => f.forEach((cb) => cb(clock)));
  };
  let visibility: DocumentVisibilityState = 'visible';
  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    clock = 0;
    visibility = 'visible';
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });
  const setVisible = (v: DocumentVisibilityState) => {
    visibility = v;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  };

  it('a hidden tab during the sample does not read as low FPS', () => {
    const { result } = renderHook(() => useLowFps(true));
    act(() => vi.advanceTimersByTime(LOW_FPS.delayMs));
    for (let i = 0; i < 20; i++) frame(16);
    setVisible('hidden');
    frame(30_000); // the browser resumes long after
    setVisible('visible');
    for (let i = 0; i < 250; i++) frame(16);
    expect(result.current).toBe(false);
  });

  it('a steady 60 fps is not low; a steady 20 fps is', () => {
    const fast = renderHook(() => useLowFps(true));
    act(() => vi.advanceTimersByTime(LOW_FPS.delayMs));
    for (let i = 0; i < 250; i++) frame(16);
    expect(fast.result.current).toBe(false);
    fast.unmount();

    frames = [];
    const slow = renderHook(() => useLowFps(true));
    act(() => vi.advanceTimersByTime(LOW_FPS.delayMs));
    for (let i = 0; i < 80; i++) frame(50);
    expect(slow.result.current).toBe(true);
  });

  it('does not run when inactive', () => {
    renderHook(() => useLowFps(false));
    act(() => vi.advanceTimersByTime(LOW_FPS.delayMs * 2));
    expect(frames).toHaveLength(0);
  });
});

describe('useMedia (CR-07)', () => {
  it('subscribes once across re-renders', () => {
    const add = vi.fn();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: add, removeEventListener: () => {} });
    const { rerender } = renderHook(() => useMedia('(min-width: 1px)'));
    for (let i = 0; i < 5; i++) rerender();
    expect(add).toHaveBeenCalledTimes(1);
  });
});
