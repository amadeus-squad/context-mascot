/**
 * Context rules: pure functions, no React, no timers.
 *
 * A rule = trigger (condition on the context) + priority + once/cooldown.
 * `pickSpontaneous` returns at most one line, and only when:
 *   - Mnémo is awake and in "on" mode (checked by the caller),
 *   - nothing is in transition and the book is closed,
 *   - the user paused for `userBusyMs` (messages yield to user actions),
 *   - the last spontaneous message is older than `minGapMs` (45 s).
 */
import { linesFor, RULES, type Line, type RuleConfig } from './content';
import type { MnemoSnapshot } from './types';

/** One-shot signals detected by Mnémo between two snapshots. Kept until consumed or expired. */
export type Signal =
  | 'restored'
  /** the restored count left 0 (set from the transition, so a 0 → 2 jump still counts) */
  | 'restored.first'
  | 'bookClosed'
  | 'milestone.25'
  | 'milestone.50'
  | 'milestone.75'
  | 'milestone.100';

export const SIGNAL_TTL_MS = 60_000;

export interface RuleContext {
  snap: MnemoSnapshot;
  now: number;
  /** ms since the last pointer/keyboard/scroll input. */
  idleMs: number;
  /** ms since the current scene started. */
  sceneMs: number;
  /** ms since the current route started. */
  routeMs: number;
  /** ms since the current card/book detail opened (0 when none). */
  detailMs: number;
  signals: ReadonlyMap<Signal, number>;
  backAndForth: boolean;
  lowFps: boolean;
}

export interface RuleMemory {
  /** trigger -> last time it fired */
  fired: Record<string, number>;
  /** trigger -> do not fire before this time ("Plus tard") */
  postponed: Record<string, number>;
  /** trigger -> rotation cursor among its lines */
  cursor: Record<string, number>;
  lastSpontaneousAt: number | null;
}

export const emptyMemory = (): RuleMemory => ({ fired: {}, postponed: {}, cursor: {}, lastSpontaneousAt: null });

const has = (c: RuleContext, s: Signal) => c.signals.has(s);

/** Conditions, keyed by trigger. Anything not listed never fires spontaneously. */
export const CONDITIONS: Record<string, (c: RuleContext, cfg: RuleConfig) => boolean> = {
  'milestone.25': (c) => has(c, 'milestone.25'),
  'milestone.50': (c) => has(c, 'milestone.50'),
  'milestone.75': (c) => has(c, 'milestone.75'),
  'milestone.100': (c) => has(c, 'milestone.100'),
  'restore.first': (c) => has(c, 'restored.first'),
  'restore.one': (c) => has(c, 'restored') && !has(c, 'restored.first'),
  'book.closed': (c) => has(c, 'bookClosed'),

  'gate.enter': (c) => c.snap.scene === 'gate' && c.snap.act === 'gate',
  'gate.hint': (c) => c.snap.scene === 'gate' && c.sceneMs > 12_000,
  'idle.gate': (c, cfg) => c.snap.scene === 'gate' && c.idleMs > cfg.idleMs,

  'discovery.enter': (c) => c.snap.act === 'discovery',
  'discovery.hint': (c) => c.snap.act === 'discovery' && c.sceneMs > 15_000,
  'revelation.enter': (c) => c.snap.act === 'revelation',
  'revelation.core': (c) => c.snap.act === 'archive' && c.snap.restored === 0 && c.sceneMs > 25_000,

  'map.enter': (c) => c.snap.scene === 'map',
  'map.annee': (c) => c.snap.scene === 'map' && c.snap.mapView === 'annee' && c.routeMs > 5_000,
  'map.pays': (c) => c.snap.scene === 'map' && c.snap.mapView === 'pays' && c.routeMs > 5_000,
  'map.categorie': (c) => c.snap.scene === 'map' && c.snap.mapView === 'categorie' && c.routeMs > 5_000,
  'map.switch': (c) => c.snap.scene === 'map' && c.routeMs > 30_000,

  'room.enter': (c) => c.snap.scene === 'room' && c.routeMs < 10_000 && c.snap.filterLabel !== null,
  'room.space': (c) => c.snap.scene === 'room' && c.snap.detail === 'none' && c.routeMs > 12_000,
  'room.next': (c) => c.snap.scene === 'room' && c.snap.detail === 'card' && c.sceneMs > 25_000,
  'room.nav': (c) => c.snap.scene === 'room' && c.sceneMs > 45_000,
  'card.open': (c) => c.snap.detail === 'card' && c.snap.selected !== null,
  'card.book': (c) => c.snap.detail === 'card' && c.detailMs > 8_000,

  'idle.lost': (c, cfg) => (c.snap.scene === 'map' || c.snap.scene === 'discovery') && c.idleMs > cfg.idleMs,
  'idle.room': (c, cfg) => c.snap.scene === 'room' && c.snap.detail === 'none' && c.idleMs > cfg.idleMs,
  'idle.card': (c, cfg) => c.snap.detail === 'card' && c.idleMs > cfg.idleMs,
  'lost.backforth': (c) => c.backAndForth,
  'list.enter': (c) => c.snap.scene === 'list',
  'perf.light': (c) => c.lowFps && c.snap.renderMode === 'full',

  'return.enter': (c) => c.snap.act === 'return',
  'present.complete': (c) => c.snap.act === 'present' && c.snap.total > 0 && c.snap.restored >= c.snap.total,
  'present.partial': (c) => c.snap.act === 'present' && c.snap.restored < c.snap.total,
};

/** Signals each trigger consumes when it fires (one message per restoration: a milestone wins over restore.*). */
const CONSUMES: Record<string, Signal[]> = {
  'milestone.25': ['milestone.25', 'restored', 'restored.first'],
  'milestone.50': ['milestone.50', 'restored', 'restored.first'],
  'milestone.75': ['milestone.75', 'restored', 'restored.first'],
  'milestone.100': ['milestone.100', 'restored', 'restored.first'],
  'restore.first': ['restored.first', 'restored'],
  'restore.one': ['restored'],
  'book.closed': ['bookClosed'],
};
export const consumedBy = (trigger: string): Signal[] => CONSUMES[trigger] ?? [];

/** True while Mnémo must not start talking on its own. */
export function isSilent(c: RuleContext, cfg: RuleConfig = RULES): boolean {
  return c.snap.transitioning || c.snap.detail === 'book' || c.idleMs < cfg.userBusyMs;
}

export interface Choice {
  trigger: string;
  line: Line;
}

/** Choose the next spontaneous line, or null. Pure: does not mutate `mem`. */
export function pickSpontaneous(c: RuleContext, mem: RuleMemory, cfg: RuleConfig = RULES, lines?: readonly Line[]): Choice | null {
  if (isSilent(c, cfg)) return null;
  if (mem.lastSpontaneousAt !== null && c.now - mem.lastSpontaneousAt < cfg.minGapMs) return null;
  const candidates = [...cfg.rules].sort((a, b) => b.priority - a.priority);
  for (const r of candidates) {
    const cond = CONDITIONS[r.trigger];
    if (!cond || !cond(c, cfg)) continue;
    const last = mem.fired[r.trigger];
    if (r.once && last !== undefined) continue;
    if (r.cooldownMs !== undefined && last !== undefined && c.now - last < r.cooldownMs) continue;
    const until = mem.postponed[r.trigger];
    if (until !== undefined && c.now < until) continue;
    const line = nextLine(r.trigger, mem, lines);
    if (line) return { trigger: r.trigger, line };
  }
  return null;
}

/** Rotate among the lines of a trigger. */
export function nextLine(trigger: string, mem: RuleMemory, lines?: readonly Line[]): Line | null {
  const pool = linesFor(trigger, lines);
  if (pool.length === 0) return null;
  return pool[(mem.cursor[trigger] ?? 0) % pool.length] ?? null;
}

/** Record that a trigger was shown. `spontaneous` lines also start the global gap. */
export function recordShown(mem: RuleMemory, trigger: string, now: number, spontaneous: boolean): RuleMemory {
  return {
    ...mem,
    fired: { ...mem.fired, [trigger]: now },
    cursor: { ...mem.cursor, [trigger]: (mem.cursor[trigger] ?? 0) + 1 },
    lastSpontaneousAt: spontaneous ? now : mem.lastSpontaneousAt,
  };
}

/** "Plus tard": forget that it fired and wait `laterMs` before offering it again. */
export function postpone(mem: RuleMemory, trigger: string, now: number, cfg: RuleConfig = RULES): RuleMemory {
  const fired = { ...mem.fired };
  delete fired[trigger];
  return { ...mem, fired, postponed: { ...mem.postponed, [trigger]: now + cfg.laterMs } };
}

/** Milestones crossed when progress moves from `before` to `after` (ratios 0..1). */
export function crossedMilestones(before: number, after: number): Signal[] {
  const out: Signal[] = [];
  for (const m of [25, 50, 75, 100] as const) {
    if (before * 100 < m && after * 100 >= m) out.push(`milestone.${m}`);
  }
  return out;
}

/** Back-and-forth detector: A→B→A→B… within the window. `history` = [route, time][] newest last. */
export function isBackAndForth(history: readonly (readonly [string, number])[], now: number, cfg: RuleConfig = RULES): boolean {
  const recent = history.filter(([, t]) => now - t <= cfg.backForthWindowMs).map(([r]) => r);
  if (recent.length < cfg.backForthHops) return false;
  const tail = recent.slice(-cfg.backForthHops);
  const distinct = new Set(tail);
  if (distinct.size !== 2) return false;
  return tail.every((r, i) => i === 0 || r !== tail[i - 1]);
}
