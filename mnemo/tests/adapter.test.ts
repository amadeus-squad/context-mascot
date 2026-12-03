import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter, EMPTY_SNAPSHOT } from '../src/adapter';

describe('memory adapter (CC-10.1)', () => {
  it('unsubscribe stops notifications and returns nothing', () => {
    const a = createMemoryAdapter(EMPTY_SNAPSHOT);
    const l = vi.fn();
    const off = a.subscribe(l);
    a.set({ restored: 1 });
    expect(off()).toBeUndefined();
    a.set({ restored: 2 });
    expect(l).toHaveBeenCalledTimes(1);
  });
});
