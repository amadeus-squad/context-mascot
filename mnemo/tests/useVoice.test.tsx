import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/assets', () => ({
  voiceUrl: () => 'voice.webm',
  loadLipSync: async () => ({ fps: 10, v: '0123' }),
}));
const { useVoice } = await import('../src/voice/useVoice');

/** Minimal controllable HTMLAudioElement. */
class FakeAudio {
  static last: FakeAudio | null = null;
  static reject = false;
  paused = true;
  ended = false;
  currentTime = 0;
  preload = '';
  onplay: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() { FakeAudio.last = this; }
  play() {
    if (FakeAudio.reject) return Promise.reject(new Error('autoplay'));
    this.paused = false;
    this.onplay?.();
    return Promise.resolve();
  }
  pause() { this.paused = true; }
  removeAttribute() {}
  load() {}
  end() { this.paused = true; this.ended = true; this.onended?.(); }
  fail() { this.paused = true; this.onerror?.(); }
}

let frames: FrameRequestCallback[] = [];
const runFrames = () => { const f = frames; frames = []; f.forEach((cb) => cb(0)); };

beforeEach(() => {
  FakeAudio.reject = false;
  frames = [];
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useVoice (CR-01)', () => {
  it('a frame queued before `ended` cannot leave speaking stuck on', async () => {
    const onEnd = vi.fn();
    const { result } = renderHook(() => useVoice('l', true, onEnd));
    await flush();
    expect(result.current.speaking).toBe(true);
    act(() => FakeAudio.last!.end());       // `ended` first…
    act(runFrames);                          // …then the pending tick
    expect(result.current).toEqual({ viseme: null, speaking: false });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('a media error after play resets speaking and calls onEnd once', async () => {
    const onEnd = vi.fn();
    const { result } = renderHook(() => useVoice('l', true, onEnd));
    await flush();
    act(() => FakeAudio.last!.fail());
    act(() => FakeAudio.last!.end());
    expect(result.current.speaking).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('refused autoplay stays silent and schedules no frame', async () => {
    FakeAudio.reject = true;
    const { result } = renderHook(() => useVoice('l', true));
    await flush();
    expect(result.current.speaking).toBe(false);
    expect(frames).toHaveLength(0);
  });

  it('unmount removes handlers', async () => {
    const { unmount } = renderHook(() => useVoice('l', true));
    await flush();
    const a = FakeAudio.last!;
    unmount();
    expect(a.onended).toBeNull();
    expect(a.onerror).toBeNull();
  });
});
