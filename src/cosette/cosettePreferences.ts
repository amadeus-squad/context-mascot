export type CosetteVerbosity = 0 | 1 | 2

export interface CosettePreferences {
  minimized: boolean
  muted: boolean
  verbosity: CosetteVerbosity
  clippy: boolean
}

export const COSETTE_STORAGE_KEY = 'cosette:preferences:v1'

export const DEFAULT_COSETTE_PREFERENCES: Readonly<CosettePreferences> = {
  minimized: false,
  muted: false,
  verbosity: 1,
  clippy: false,
}

export const VERBOSITY_LABELS: Readonly<Record<CosetteVerbosity, string>> = {
  0: 'Discrète',
  1: 'Équilibrée',
  2: 'Bavarde',
}

export const CLIPPY_LINES: readonly string[] = [
  'Hé ! Écoute ! On dirait que tu explores un musée ! Veux-tu que je t’aide encore ?',
  'Toc toc ! Tu es toujours là ? Clique sur le bouton principal, promis ça vaut le détour !',
  'Psst ! Je vois que tu hésites… Je peux te relire la consigne autant de fois que tu veux !',
]

export const BAVARDE_NUDGE = 'Besoin d’un coup de pouce ? Tu peux suivre l’indication ci-dessus ou ajuster ma fréquence.'

function isVerbosity(value: unknown): value is CosetteVerbosity {
  return value === 0 || value === 1 || value === 2
}

export function loadCosettePreferences(): CosettePreferences {
  try {
    const raw = window.localStorage.getItem(COSETTE_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_COSETTE_PREFERENCES }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_COSETTE_PREFERENCES }
    const record = parsed as Record<string, unknown>
    return {
      minimized: typeof record.minimized === 'boolean' ? record.minimized : DEFAULT_COSETTE_PREFERENCES.minimized,
      muted: typeof record.muted === 'boolean' ? record.muted : DEFAULT_COSETTE_PREFERENCES.muted,
      verbosity: isVerbosity(record.verbosity) ? record.verbosity : DEFAULT_COSETTE_PREFERENCES.verbosity,
      clippy: typeof record.clippy === 'boolean' ? record.clippy : DEFAULT_COSETTE_PREFERENCES.clippy,
    }
  } catch {
    return { ...DEFAULT_COSETTE_PREFERENCES }
  }
}

export function saveCosettePreferences(prefs: CosettePreferences): void {
  try {
    window.localStorage.setItem(COSETTE_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore storage errors (private browsing or quota limits).
  }
}
