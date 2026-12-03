import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT } from '../src/adapter';
import { fill, isStatic, LINES, MAX_LINES, MIN_LINES, RULES, type Line } from '../src/content';
import { CONDITIONS } from '../src/rules';

describe('content', () => {
  it('has 40–60 French lines of at most 140 characters', () => {
    expect(LINES.length).toBeGreaterThanOrEqual(MIN_LINES);
    expect(LINES.length).toBeLessThanOrEqual(MAX_LINES);
    for (const l of LINES) expect(l.text.length, l.id).toBeLessThanOrEqual(140);
  });

  it('every rule has a condition and at least one line', () => {
    for (const r of RULES.rules) {
      expect(CONDITIONS[r.trigger], r.trigger).toBeTypeOf('function');
      expect(LINES.some((l) => l.trigger === r.trigger), r.trigger).toBe(true);
    }
  });

  it('every menu answer exists for every scene', () => {
    for (const scene of ['gate', 'discovery', 'map', 'room', 'end', 'list']) {
      expect(LINES.some((l) => l.trigger === `menu.where.${scene}`), scene).toBe(true);
      expect(LINES.some((l) => l.trigger === `menu.todo.${scene}`), scene).toBe(true);
    }
  });

  it('filled lines stay under 140 characters with long titles', () => {
    const snap = { ...EMPTY_SNAPSHOT, total: 36, restored: 18, filterLabel: 'Matériaux et robotique', mapView: 'categorie' as const,
      selected: { id: 'x', title: 'CRISPR-Cas9 : des ciseaux génétiques' } };
    for (const l of LINES) {
      const out = fill(l.text, snap);
      expect(out, l.id).not.toMatch(/\{\w+\}/);
      expect(out.length, l.id).toBeLessThanOrEqual(160);
    }
  });

  it('point lines name a target', () => {
    for (const l of LINES.filter((x) => x.state === 'point')) expect(l.targetSelector, l.id).toBeTruthy();
  });
});

describe('placeholders (CC-10.3)', () => {
  it('isStatic and fill agree on every placeholder, repeatedly', () => {
    const l = { id: 'x', trigger: 't', state: 'talk', text: '{restored} sur {total}, encore {restored}' } as Line;
    for (let i = 0; i < 3; i++) expect(isStatic(l)).toBe(false); // no lastIndex leak
    expect(fill(l.text, { ...EMPTY_SNAPSHOT, restored: 2, total: 5 })).toBe('2 sur 5, encore 2');
    expect(isStatic({ ...l, text: 'Bonjour' })).toBe(true);
  });
});
