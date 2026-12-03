import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT } from '../src/adapter';
import { fillVars, LINES, MAP_NAMES, PLACEHOLDER } from '../src/content';
import { voiceKey, type PartsMap } from '../src/voice/parts';
import vocab from '../content/voice-vocab.json';

const line = (id: string) => LINES.find((l) => l.id === id)!;
const map: PartsMap = {
  lines: { progress: [{ v: 'restored' }, { t: 'souvenirs-sur' }, { v: 'total' }, { t: 'p.2' }, { v: 'percent' }, { t: 'p.3' }],
    'card-open': [{ v: 'title' }, { t: 'c.1' }],
    'where-map': [{ t: 'w.0' }, { v: 'view' }, { t: 'w.1' }] },
  values: { title: { 'CRISPR-Cas9': 'title.crispr-cas9' }, view: { 'du monde': 'view.du-monde' } },
  maxNumber: 100,
};
const snap = { ...EMPTY_SNAPSHOT, total: 12, restored: 3 };

describe('voiceKey', () => {
  it('a static line plays its own clip', () => {
    const l = LINES.find((x) => !new RegExp(PLACEHOLDER).test(x.text))!;
    expect(voiceKey(l, snap, map)).toBe(l.id);
  });

  it('a line with numbers chains fixed chunks and number clips', () => {
    expect(voiceKey(line('progress'), snap, map)).toBe('parts:n.3|souvenirs-sur|n.12|p.2|n.25|p.3');
  });

  it('a recorded title / map view is chained', () => {
    expect(voiceKey(line('card-open'), { ...snap, selected: { id: 'c', title: 'CRISPR-Cas9' } }, map)).toBe('parts:title.crispr-cas9|c.1');
    expect(voiceKey(line('where-map'), { ...snap, mapView: 'pays' }, map)).toBe('parts:w.0|view.du-monde|w.1');
  });

  it('an unrecorded value leaves the line unvoiced (no mixed voices)', () => {
    expect(voiceKey(line('card-open'), { ...snap, selected: { id: 'x', title: 'Inconnu' } }, map)).toBeNull();
    expect(voiceKey(line('progress'), { ...snap, total: 500, restored: 3 }, map)).toBeNull();
    expect(voiceKey(line('progress'), snap, null)).toBeNull();
  });
});

describe('voice-vocab.json', () => {
  it('covers the fallback values and every map view the text can use', () => {
    const d = fillVars(EMPTY_SNAPSHOT);
    expect(vocab.titles).toContain(d.title);
    expect(vocab.filters).toContain(d.filter);
    expect(vocab.views).toEqual(expect.arrayContaining(Object.values(MAP_NAMES)));
    expect(vocab.maxNumber).toBeGreaterThanOrEqual(100); // {percent}
  });
});
