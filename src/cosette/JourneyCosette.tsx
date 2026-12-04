import { Component, lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { MnemoClip } from './useMnemoStore'
import lines from './journey-lines.fr.json'
import { speak, stopVoice, voiceBase } from './voice'
import {
  BAVARDE_NUDGE,
  CLIPPY_LINES,
  loadCosettePreferences,
  saveCosettePreferences,
  VERBOSITY_LABELS,
  type CosettePreferences,
  type CosetteVerbosity,
} from './cosettePreferences'
import './journey-cosette.css'

const JourneyModel = lazy(() => import('./JourneyModel'))

const journey = {
  landing: { clips: ['appear', 'talk'], progress: 0.15 },
  gate: { clips: ['point'], progress: 0.25 },
  discovery: { clips: ['think', 'talk'], progress: 0.45 },
  map: { clips: ['point'], progress: 0.6 },
  room: { clips: ['think'], progress: 0.75 },
  restored: { clips: ['celebrate'], progress: 0.9 },
  returning: { clips: ['sleep', 'wake', 'talk'], progress: 1 },
  end: { clips: ['celebrate', 'disappear'], progress: 1 },
} as const satisfies Record<string, { clips: readonly MnemoClip[]; progress: number }>

const journeyVoiceBase = voiceBase({
  ...import.meta.env,
  VITE_COSETTE_VOICE: import.meta.env.VITE_COSETTE_VOICE ?? 'on',
})

const IDLE_DELAY_MS: Partial<Record<CosetteVerbosity, number>> = {
  1: 25_000,
  2: 12_000,
}
const CLIPPY_INTERVAL_MS = 8_000

export type JourneyStage = keyof typeof journey

class CosetteCanvasBoundary extends Component<Readonly<{ children: ReactNode }>, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

function CosetteSettingsPanel({
  panelId,
  prefs,
  onVerbosityChange,
  onToggleClippy,
  onClose,
}: Readonly<{
  panelId: string
  prefs: CosettePreferences
  onVerbosityChange: (verbosity: CosetteVerbosity) => void
  onToggleClippy: () => void
  onClose: () => void
}>) {
  const sliderId = useId()

  return (
    <div
      id={panelId}
      className="journey-cosette__settings"
      role="region"
      aria-label="Réglages de Cosette"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <label className="journey-cosette__slider-label" htmlFor={sliderId}>
        Fréquence : <strong>{VERBOSITY_LABELS[prefs.verbosity]}</strong>
      </label>
      <input
        id={sliderId}
        className="journey-cosette__slider"
        type="range"
        min={0}
        max={2}
        step={1}
        value={prefs.verbosity}
        aria-valuetext={VERBOSITY_LABELS[prefs.verbosity]}
        onChange={(event) => onVerbosityChange(Number(event.target.value) as CosetteVerbosity)}
      />
      <div className="journey-cosette__scale" aria-hidden="true">
        <span>Discrète</span>
        <span>Équilibrée</span>
        <span>Bavarde</span>
      </div>
      <button
        type="button"
        className="journey-cosette__btn journey-cosette__btn--clippy"
        aria-pressed={prefs.clippy}
        onClick={onToggleClippy}
      >
        {prefs.clippy ? 'Mode Clippy : activé' : 'Mode Clippy (insistant)'}
      </button>
    </div>
  )
}

function CosetteMessage({
  line,
  prefs,
  discreetRevealed,
  idleNudge,
  clippyIndex,
  onRevealDiscreet,
  onDisableClippy,
}: Readonly<{
  line: string
  prefs: CosettePreferences
  discreetRevealed: boolean
  idleNudge: boolean
  clippyIndex: number
  onRevealDiscreet: () => void
  onDisableClippy: () => void
}>) {
  if (prefs.muted) {
    return <span role="status" aria-live="polite" className="journey-cosette__muted">Cosette est en mode silencieux.</span>
  }

  if (prefs.clippy) {
    return (
      <>
        <span className="journey-cosette__badge">Mode Clippy</span>
        <span role="status" aria-live="polite">
          {line} {CLIPPY_LINES[clippyIndex % CLIPPY_LINES.length]}
        </span>
        <button type="button" className="journey-cosette__btn" onClick={onDisableClippy}>
          Calmer Cosette
        </button>
      </>
    )
  }

  if (prefs.verbosity === 0 && !discreetRevealed) {
    return (
      <span role="status" aria-live="polite">
        <button type="button" className="journey-cosette__btn" onClick={onRevealDiscreet}>
          Afficher l’indice
        </button>
      </span>
    )
  }

  return (
    <span role="status" aria-live="polite">
      {line}
      {prefs.verbosity >= 1 && idleNudge ? ` ${BAVARDE_NUDGE}` : ''}
    </span>
  )
}

export function JourneyCosette({ stage, lineId = stage, textOnly = false }: Readonly<{
  stage: JourneyStage
  lineId?: keyof typeof lines
  textOnly?: boolean
}>) {
  const { clips, progress } = journey[stage]
  const model = useRef<HTMLDivElement>(null)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const [prefs, setPrefs] = useState<CosettePreferences>(loadCosettePreferences)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [discreetRevealedFor, setDiscreetRevealedFor] = useState<string | null>(null)
  const [idleNudge, setIdleNudge] = useState(false)
  const [clippyIndex, setClippyIndex] = useState(0)

  const updatePrefs = (patch: Partial<CosettePreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      saveCosettePreferences(next)
      return next
    })
  }

  useEffect(() => {
    if (prefs.minimized) return
    const surface = model.current
    if (!surface) return

    function follow(event: PointerEvent) {
      if (!surface || event.pointerType === 'touch') return
      const horizontal = (event.clientX / window.innerWidth - 0.5) * 48
      const vertical = (event.clientY / window.innerHeight - 0.5) * 28
      surface.style.setProperty('--cosette-pointer-x', `${horizontal}px`)
      surface.style.setProperty('--cosette-pointer-y', `${vertical}px`)
    }

    window.addEventListener('pointermove', follow, { passive: true })
    return () => window.removeEventListener('pointermove', follow)
  }, [stage, textOnly, prefs.minimized])

  useEffect(() => {
    if (!journeyVoiceBase) return
    if (prefs.muted || prefs.minimized) {
      stopVoice()
      return
    }
    return stopVoice
  }, [lineId, prefs.muted, prefs.minimized])

  useEffect(() => {
    setIdleNudge(false)
    const delay = IDLE_DELAY_MS[prefs.verbosity]
    if (prefs.minimized || prefs.muted || prefs.clippy || delay === undefined) return

    let timer = window.setTimeout(() => setIdleNudge(true), delay)
    const reset = () => {
      window.clearTimeout(timer)
      setIdleNudge(false)
      timer = window.setTimeout(() => setIdleNudge(true), delay)
    }

    window.addEventListener('pointerdown', reset, { passive: true })
    window.addEventListener('keydown', reset, { passive: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', reset)
    }
  }, [stage, lineId, prefs.minimized, prefs.muted, prefs.clippy, prefs.verbosity])

  useEffect(() => {
    if (prefs.minimized || prefs.muted || !prefs.clippy) return
    const interval = window.setInterval(() => {
      setClippyIndex((i) => (i + 1) % CLIPPY_LINES.length)
    }, CLIPPY_INTERVAL_MS)
    return () => window.clearInterval(interval)
  }, [prefs.minimized, prefs.muted, prefs.clippy])

  if (prefs.minimized) {
    return (
      <figure className="journey-cosette journey-cosette--minimized" data-stage={stage} data-minimized="true">
        <button
          type="button"
          className="journey-cosette__restore"
          aria-expanded={false}
          aria-label="Afficher Cosette, gardienne des souvenirs"
          onClick={() => updatePrefs({ minimized: false })}
        >
          Afficher Cosette
        </button>
      </figure>
    )
  }

  const closeSettings = () => {
    setSettingsOpen(false)
    settingsButtonRef.current?.focus()
  }

  return (
    <figure
      className="journey-cosette"
      data-stage={stage}
      data-verbosity={prefs.verbosity}
      data-clippy={prefs.clippy && !prefs.muted ? 'true' : undefined}
    >
      {!textOnly && typeof WebGL2RenderingContext !== 'undefined' && (
        <div key={stage} ref={model} className="journey-cosette__model" aria-hidden="true">
          <CosetteCanvasBoundary>
            <Suspense fallback={null}>
              <JourneyModel clips={clips} progress={progress} />
            </Suspense>
          </CosetteCanvasBoundary>
        </div>
      )}
      <figcaption>
        <strong>Cosette, gardienne des souvenirs</strong>
        <CosetteMessage
          line={lines[lineId]}
          prefs={prefs}
          discreetRevealed={discreetRevealedFor === lineId}
          idleNudge={idleNudge}
          clippyIndex={clippyIndex}
          onRevealDiscreet={() => setDiscreetRevealedFor(lineId)}
          onDisableClippy={() => updatePrefs({ clippy: false })}
        />
        <div className="journey-cosette__actions" role="group" aria-label="Contrôles de Cosette">
          {journeyVoiceBase && !prefs.muted && (
            <button type="button" className="journey-cosette__listen" onClick={() => speak([`journey.${lineId}`], journeyVoiceBase)}>
              Écouter Cosette
            </button>
          )}
          <button
            type="button"
            className="journey-cosette__btn"
            aria-pressed={prefs.muted}
            onClick={() => updatePrefs({ muted: !prefs.muted })}
          >
            {prefs.muted ? 'Réactiver' : 'Taire'}
          </button>
          <button
            ref={settingsButtonRef}
            type="button"
            className="journey-cosette__btn"
            aria-expanded={settingsOpen}
            aria-controls={panelId}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            Réglages
          </button>
          <button
            type="button"
            className="journey-cosette__btn"
            aria-label="Réduire Cosette"
            onClick={() => {
              setSettingsOpen(false)
              updatePrefs({ minimized: true })
            }}
          >
            Réduire
          </button>
        </div>
        {settingsOpen && (
          <CosetteSettingsPanel
            panelId={panelId}
            prefs={prefs}
            onVerbosityChange={(verbosity) => updatePrefs({ verbosity, clippy: false })}
            onToggleClippy={() => updatePrefs({ clippy: !prefs.clippy, muted: false })}
            onClose={closeSettings}
          />
        )}
      </figcaption>
    </figure>
  )
}
