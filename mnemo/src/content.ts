/** French dialogue + rule tunables, validated with Zod at load. */
import { z } from 'zod';
import rawLines from '../content/lines.fr.json';
import rawRules from '../content/rules.json';
import { POSES, type MnemoAction, type MnemoSnapshot } from './types';

const actionSchema: z.ZodType<MnemoAction> = z.union([
  // same-origin absolute path only: rejects //host and /\host (protocol-relative after URL parsing)
  z.object({ type: z.literal('navigate'), to: z.string().regex(/^\/(?![/\\])/, 'must be a same-origin absolute path') }),
  z.object({ type: z.literal('openBook') }),
  z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('returnToPresent') }),
  z.object({ type: z.literal('setRenderMode'), mode: z.enum(['full', 'light', 'text']) }),
]);

export const TONES = ['accueil', 'guide', 'emerveille', 'mystere', 'joie', 'emu', 'rassurant', 'complice',
  'chuchote', 'reveil', 'enthousiaste'] as const;

export const lineSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  trigger: z.string().min(1),
  state: z.enum(POSES),
  text: z.string().min(1).max(140),
  /** how the line is spoken (scripts/build-voice-qwen.py TONES): voice only, the bubble ignores it */
  tone: z.enum(TONES).optional(),
  targetSelector: z.string().optional(),
  action: z.object({ label: z.string().min(1).max(32), do: actionSchema }).optional(),
});
export type Line = z.infer<typeof lineSchema>;

/** content budget: enough variety without becoming chatty */
export const MIN_LINES = 40;
export const MAX_LINES = 60;

export const linesSchema = z.array(lineSchema).min(MIN_LINES).max(MAX_LINES)
  .refine((ls) => new Set(ls.map((l) => l.id)).size === ls.length, 'duplicate line id');

const ms = z.number().int().positive();

export const ruleConfigSchema = z.object({
  minGapMs: z.number().int().positive(),
  idleMs: z.number().int().positive(),
  userBusyMs: z.number().int().nonnegative(),
  snoozeMs: z.number().int().positive(),
  laterMs: z.number().int().positive(),
  backForthWindowMs: z.number().int().positive(),
  backForthHops: z.number().int().min(2),
  happyMs: z.number().int().positive(),
  thinkMs: z.number().int().positive(),
  /** scene/route/detail delays before a contextual hint (were hard-coded in rules.ts) */
  hintsMs: z.object({ gate: ms, discovery: ms, revelationCore: ms }),
  mapMs: z.object({ view: ms, switch: ms }),
  roomMs: z.object({ enterWindow: ms, space: ms, next: ms, nav: ms }),
  cardMs: z.object({ book: ms }),
  rules: z.array(z.object({
    trigger: z.string(),
    priority: z.number(),
    once: z.boolean().optional(),
    cooldownMs: z.number().int().positive().optional(),
  })),
});
export type RuleConfig = z.infer<typeof ruleConfigSchema>;

export const LINES: readonly Line[] = linesSchema.parse(rawLines);
export const RULES: RuleConfig = ruleConfigSchema.parse(rawRules);

/** The mascot's name, as shown and spoken (code identifiers keep `Mnemo`). */
export const NAME = 'Cosette';

export const linesFor = (trigger: string, lines: readonly Line[] = LINES) => lines.filter((l) => l.trigger === trigger);

/** `{name}` placeholders; the only definition of the syntax (fresh RegExp per use: /g is stateful). */
export const PLACEHOLDER = String.raw`\{(\w+)\}`;
const placeholders = () => new RegExp(PLACEHOLDER, 'g');

/** Lines whose text has no {placeholder}: those get a pre-recorded voice. */
export const isStatic = (l: Line) => !placeholders().test(l.text);

export const MAP_NAMES: Record<string, string> = { annee: 'du temps', pays: 'du monde', categorie: 'des catégories' };

/** Values of {filter} {title} {restored} {total} {percent} {view} for a host snapshot. */
export function fillVars(s: MnemoSnapshot): Record<string, string> {
  const percent = s.total > 0 ? Math.round((s.restored / s.total) * 100) : 0;
  return {
    filter: s.filterLabel ?? 'de l’Archive',
    title: s.selected?.title ?? s.lastRestoredTitle ?? 'ce souvenir',
    restored: String(s.restored),
    total: String(s.total),
    percent: String(percent),
    view: s.mapView ? MAP_NAMES[s.mapView] ?? '' : '',
  };
}

/** Fill the placeholders from the host snapshot. */
export function fill(text: string, s: MnemoSnapshot): string {
  const vars = fillVars(s);
  return text.replace(placeholders(), (m, k: string) => vars[k] ?? m).replace(/\s{2,}/g, ' ').trim();
}
