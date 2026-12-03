import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sync = async () => ({ fps: 10, v: '0123' });
const one = (src: string) => ({ segments: [{ src, sync }] });
let clips = [one('voice.webm')];
vi.mock('../src/assets', () => ({ voiceClips: () => clips }));
const { useVoice } = await import('../src/voice/useVoice');

/** Minimal controllable HTMLAudioElement. */
class FakeAudio {
  static last: FakeAudio | null = null;
  static reject: Error | false = false;
  static all: FakeAudio[] = [];
  static rejectSrc: string | null = null;
  src: string;
  paused = true;
  ended = false;
  currentTime = 0;
  preload = '';
  onplay: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor(src: string) { this.src = src; FakeAudio.last = this; FakeAudio.all.push(this); }
  play() {
    if (FakeAudio.reject && (!FakeAudio.rejectSrc || FakeAudio.rejectSrc === this.src)) return Promise.reject(FakeAudio.reject);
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
  FakeAudio.all = [];
  FakeAudio.rejectSrc = null;
  clips = [one('voice.webm')];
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
    expect(result.current).toEqual({ viseme: null, speaking: false, voiced: true });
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
    FakeAudio.reject = new Error('autoplay');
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

describe('useVoice: Qwen3 first, Piper fallback', () => {
  beforeEach(() => {
    clips = [one('qwen.ogg'), one('piper.webm')];
  });

  it('plays the Qwen3 clip when it works', async () => {
    const { result } = renderHook(() => useVoice('l', true));
    await flush();
    expect(FakeAudio.all.map((a) => a.src)).toEqual(['qwen.ogg']);
    expect(result.current.speaking).toBe(true);
  });

  it('a Qwen3 clip that fails before starting hands over to Piper', async () => {
    FakeAudio.reject = new Error('decode');
    FakeAudio.rejectSrc = 'qwen.ogg';
    const { result } = renderHook(() => useVoice('l', true));
    await flush();
    await flush();
    expect(FakeAudio.all.map((a) => a.src)).toEqual(['qwen.ogg', 'piper.webm']);
    expect(FakeAudio.all[0]!.onplay).toBeNull(); // the failed clip is released
    expect(result.current.speaking).toBe(true);
  });

  it('a refused autoplay does not retry with Piper', async () => {
    FakeAudio.reject = new DOMException('no', 'NotAllowedError');
    const { result } = renderHook(() => useVoice('l', true));
    await flush();
    await flush();
    expect(FakeAudio.all).toHaveLength(1);
    expect(result.current).toEqual({ viseme: null, speaking: false, voiced: false });
  });

  it('mute: disabled voice creates no audio; muting mid-line stops it', async () => {
    const off = renderHook(() => useVoice('l', false));
    await flush();
    expect(FakeAudio.all).toHaveLength(0);
    off.unmount();

    const { result, rerender } = renderHook(({ on }) => useVoice('l', on), { initialProps: { on: true } });
    await flush();
    const a = FakeAudio.last!;
    rerender({ on: false });
    expect(a.paused).toBe(true);
    expect(result.current.speaking).toBe(false);
  });

  it('the mouth follows the clip visemes', async () => {
    const { result } = renderHook(() => useVoice('l', true));
    await flush();
    FakeAudio.last!.currentTime = 0.25; // frame 2 at 10 fps
    act(runFrames);
    expect(result.current.viseme).toBe(2);
  });
});

describe('useVoice: chained parts (lines with values)', () => {
  beforeEach(() => {
    clips = [{ segments: ['a.ogg', 'n.3.ogg', 'b.ogg'].map((src) => ({ src, sync })) }];
  });

  it('plays every part in order, speaking from the first to the last, then calls onEnd once', async () => {
    const onEnd = vi.fn();
    const { result } = renderHook(() => useVoice('parts:a|n.3|b', true, onEnd));
    await flush();
    const [a, n, b] = FakeAudio.all;
    expect(a!.paused).toBe(false);
    expect(n!.paused).toBe(true); // preloaded, not playing yet
    act(() => a!.end());
    await flush();
    expect(n!.paused).toBe(false);
    expect(result.current.speaking).toBe(true);
    act(() => n!.end());
    await flush();
    expect(result.current.speaking).toBe(true);
    expect(onEnd).not.toHaveBeenCalled();
    act(() => b!.end());
    expect(result.current).toEqual({ viseme: null, speaking: false, voiced: true });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('the mouth reads the lip-sync of the part playing', async () => {
    const { result } = renderHook(() => useVoice('parts:a|n.3|b', true));
    await flush();
    act(() => FakeAudio.all[0]!.end());
    await flush();
    FakeAudio.all[1]!.currentTime = 0.35; // frame 3 at 10 fps
    act(runFrames);
    expect(result.current.viseme).toBe(3);
  });

  it('muting mid-chain stops it and the next parts never play', async () => {
    const { result, rerender } = renderHook(({ on }) => useVoice('parts:a|n.3|b', on), { initialProps: { on: true } });
    await flush();
    rerender({ on: false });
    expect(FakeAudio.all.every((a) => a.paused)).toBe(true);
    expect(FakeAudio.all[1]!.onplay).toBeNull();
    expect(result.current.speaking).toBe(false);
  });
});
