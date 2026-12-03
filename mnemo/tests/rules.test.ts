import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT } from '../src/adapter';
import { RULES } from '../src/content';
import {
  CONDITIONS, consumedBy, crossedMilestones, emptyMemory, MILESTONES, isBackAndForth, isSilent, pickSpontaneous, postpone, recordShown,
  type RuleContext, type Signal,
} from '../src/rules';
import type { MnemoSnapshot } from '../src/types';

const ctx = (snap: Partial<MnemoSnapshot> = {}, over: Partial<RuleContext> = {}): RuleContext => ({
  snap: { ...EMPTY_SNAPSHOT, total: 12, ...snap },
  now: 100_000,
  idleMs: 5_000,
  sceneMs: 1_000,
  routeMs: 1_000,
  detailMs: 0,
  signals: new Map<Signal, number>(),
  backAndForth: false,
  lowFps: false,
  ...over,
});

describe('rules', () => {
  it('welcomes at the gate', () => {
    expect(pickSpontaneous(ctx(), emptyMemory())?.trigger).toBe('gate.enter');
  });

  it('fires a once-rule only once', () => {
    const mem = recordShown(emptyMemory(), 'gate.enter', 0, false);
    expect(pickSpontaneous(ctx(), mem)?.trigger).not.toBe('gate.enter');
  });

  it('allows at most one spontaneous message every 45 s', () => {
    const mem = recordShown(emptyMemory(), 'gate.enter', 100_000 - 10_000, true);
    expect(pickSpontaneous(ctx({ scene: 'map', act: 'archive', route: '/carte/annee' }), mem)).toBeNull();
    expect(pickSpontaneous(ctx({ scene: 'map', act: 'archive' }, { now: 100_000 + RULES.minGapMs }), mem)?.trigger)
      .toBe('map.enter');
  });

  it('stays silent during transitions, while the book is open and while the user acts', () => {
    expect(pickSpontaneous(ctx({ transitioning: true }), emptyMemory())).toBeNull();
    expect(pickSpontaneous(ctx({ scene: 'room', detail: 'book' }), emptyMemory())).toBeNull();
    expect(pickSpontaneous(ctx({}, { idleMs: 500 }), emptyMemory())).toBeNull();
    expect(isSilent(ctx({}, { idleMs: RULES.userBusyMs + 1 }))).toBe(false);
  });

  it('milestones beat everything else and consume their signals', () => {
    const signals = new Map<Signal, number>([['milestone.50', 99_000], ['restored', 99_000]]);
    const c = ctx({ scene: 'room', act: 'archive', restored: 6, filterLabel: 'Santé' }, { signals });
    expect(pickSpontaneous(c, emptyMemory())?.trigger).toBe('milestone.50');
    expect(consumedBy('milestone.50')).toContain('restored');
  });

  it('respects cooldowns', () => {
    const c = ctx({ scene: 'room', act: 'archive', filterLabel: 'Santé' });
    const mem = recordShown(emptyMemory(), 'room.enter', 100_000 - 60_000, false);
    expect(pickSpontaneous(c, mem)?.trigger).not.toBe('room.enter');
    expect(pickSpontaneous({ ...c, now: 100_000 + 300_000 }, mem)?.trigger).toBe('room.enter');
  });

  it('"Plus tard" re-offers a once-rule after laterMs', () => {
    let mem = recordShown(emptyMemory(), 'gate.enter', 100_000, true);
    mem = postpone({ ...mem, lastSpontaneousAt: null }, 'gate.enter', 100_000);
    expect(pickSpontaneous(ctx(), mem)?.trigger).not.toBe('gate.enter');
    expect(pickSpontaneous(ctx({}, { now: 100_000 + RULES.laterMs + 1 }), mem)?.trigger).toBe('gate.enter');
  });

  it('helps when the user is idle for 20 s on a map', () => {
    const mem = recordShown(emptyMemory(), 'map.enter', 0, false);
    const c = ctx({ scene: 'map', act: 'archive', mapView: 'annee' }, { idleMs: RULES.idleMs + 1, routeMs: 2_000 });
    expect(pickSpontaneous(c, mem)?.trigger).toBe('idle.lost');
  });

  it('rotates between lines of the same trigger', () => {
    const a = pickSpontaneous(ctx({ act: 'present', scene: 'end', restored: 2 }), emptyMemory());
    expect(a?.trigger).toBe('present.partial');
  });

  it('detects crossed milestones', () => {
    expect(crossedMilestones(0.2, 0.55)).toEqual(['milestone.25', 'milestone.50']);
    expect(crossedMilestones(0.5, 0.5)).toEqual([]);
    expect(crossedMilestones(11 / 12, 1)).toEqual(['milestone.100']);
  });

  it('detects back-and-forth navigation', () => {
    const h: [string, number][] = [['/carte/annee', 1], ['/carte/pays', 2], ['/carte/annee', 3], ['/carte/pays', 4]];
    expect(isBackAndForth(h, 10)).toBe(true);
    expect(isBackAndForth(h.slice(0, 3), 10)).toBe(false);
    expect(isBackAndForth([...h.slice(0, 3), ['/liste', 4]], 10)).toBe(false);
    expect(isBackAndForth(h, 10 + RULES.backForthWindowMs)).toBe(false);
  });
});

describe('rule configuration (CC-06, CC-07)', () => {
  it('every milestone has a condition, consumes its signals and is detected', () => {
    for (const m of MILESTONES) {
      const s = `milestone.${m}` as const;
      expect(CONDITIONS[s], s).toBeTypeOf('function');
      expect(consumedBy(s)).toEqual(expect.arrayContaining([s, 'restored', 'restored.first']));
    }
    expect(crossedMilestones(0, 1)).toEqual(MILESTONES.map((m) => `milestone.${m}`));
  });

  it('hint delays come from the JSON config, not from code', () => {
    const c = ctx({ scene: 'gate' }, { sceneMs: 5_000 });
    expect(CONDITIONS['gate.hint']!(c, RULES)).toBe(false);
    expect(CONDITIONS['gate.hint']!(c, { ...RULES, hintsMs: { ...RULES.hintsMs, gate: 4_000 } })).toBe(true);
    const card = ctx({ detail: 'card' }, { detailMs: 9_000 });
    expect(CONDITIONS['card.book']!(card, RULES)).toBe(true);
    expect(CONDITIONS['card.book']!(card, { ...RULES, cardMs: { book: 10_000 } })).toBe(false);
  });
});
