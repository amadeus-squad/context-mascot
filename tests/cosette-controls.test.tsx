import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { JourneyCosette } from '../src/cosette/JourneyCosette'
import {
  BAVARDE_NUDGE,
  CLIPPY_LINES,
  COSETTE_STORAGE_KEY,
  DEFAULT_COSETTE_PREFERENCES,
  loadCosettePreferences,
  saveCosettePreferences,
} from '../src/cosette/cosettePreferences'

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  window.localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(() => root.unmount())
  host.remove()
  window.localStorage.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('cosettePreferences', () => {
  test('loads defaults when storage is empty, malformed, or unavailable', () => {
    expect(loadCosettePreferences()).toEqual(DEFAULT_COSETTE_PREFERENCES)

    window.localStorage.setItem(COSETTE_STORAGE_KEY, 'not-json')
    expect(loadCosettePreferences()).toEqual(DEFAULT_COSETTE_PREFERENCES)

    window.localStorage.setItem(COSETTE_STORAGE_KEY, 'null')
    expect(loadCosettePreferences()).toEqual(DEFAULT_COSETTE_PREFERENCES)

    window.localStorage.setItem(COSETTE_STORAGE_KEY, JSON.stringify({ minimized: 'yes', verbosity: 9 }))
    expect(loadCosettePreferences()).toEqual(DEFAULT_COSETTE_PREFERENCES)

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    expect(() => saveCosettePreferences({ minimized: true, muted: false, verbosity: 0, clippy: false })).not.toThrow()
  })

  test('saves and reloads valid preferences', () => {
    const custom = { minimized: true, muted: true, verbosity: 2 as const, clippy: true }
    saveCosettePreferences(custom)
    expect(loadCosettePreferences()).toEqual(custom)
  })
})

describe('JourneyCosette controls and accessibility', () => {
  test('minimizing hides Cosette, persists in localStorage, and restoring brings her back', async () => {
    await act(() => root.render(<JourneyCosette stage="landing" textOnly />))
    const minimizeBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Réduire Cosette"]')!
    expect(minimizeBtn).not.toBeNull()

    await act(() => minimizeBtn.click())
    expect(host.querySelector('[data-minimized="true"]')).not.toBeNull()
    expect(loadCosettePreferences().minimized).toBe(true)

    const restoreBtn = host.querySelector<HTMLButtonElement>('.journey-cosette__restore')!
    expect(restoreBtn.getAttribute('aria-expanded')).toBe('false')

    await act(() => restoreBtn.click())
    expect(host.querySelector('[data-minimized="true"]')).toBeNull()
    expect(loadCosettePreferences().minimized).toBe(false)
  })

  test('muting silences Cosette, hides the listen button, and persists across remounts', async () => {
    await act(() => root.render(<JourneyCosette stage="gate" textOnly />))
    expect(host.querySelector('.journey-cosette__listen')).not.toBeNull()

    const muteBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Taire')!
    await act(() => muteBtn.click())

    expect(muteBtn.getAttribute('aria-pressed')).toBe('true')
    expect(muteBtn.textContent).toBe('Réactiver')
    expect(host.querySelector('.journey-cosette__listen')).toBeNull()
    expect(host.querySelector('[role="status"]')?.textContent).toContain('silencieux')
    expect(loadCosettePreferences().muted).toBe(true)

    // Remount to confirm localStorage persistence.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(() => root.render(<JourneyCosette stage="map" textOnly />))
    expect(host.querySelector('[role="status"]')?.textContent).toContain('silencieux')

    const unmuteBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Réactiver')!
    await act(() => unmuteBtn.click())
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Choisis une salle')
  })

  test('settings panel opens, closes with Escape returning focus, and switches verbosity levels', async () => {
    vi.useFakeTimers()
    await act(() => root.render(<JourneyCosette stage="room" textOnly />))

    const settingsBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Réglages')!
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false')

    await act(() => settingsBtn.click())
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true')

    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(slider.getAttribute('aria-valuetext')).toBe('Équilibrée')

    // Switch to Discrète (0): hint is tucked behind a button until requested.
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '0')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(loadCosettePreferences().verbosity).toBe(0)
    const revealBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Afficher l’indice')!
    expect(revealBtn).not.toBeNull()

    await act(() => revealBtn.click())
    expect(host.querySelector('[role="status"]')?.textContent).toContain('« Restaurer le souvenir »')

    // Switch to Bavarde (2): triggers an inactivity nudge after 12 s and resets on keydown.
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '2')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(loadCosettePreferences().verbosity).toBe(2)

    await act(() => vi.advanceTimersByTime(8_000))
    await act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' })))
    await act(() => vi.advanceTimersByTime(8_000))
    expect(host.querySelector('[role="status"]')?.textContent).not.toContain(BAVARDE_NUDGE)

    await act(() => vi.advanceTimersByTime(5_000))
    expect(host.querySelector('[role="status"]')?.textContent).toContain(BAVARDE_NUDGE)

    // Press Escape inside the settings panel to close it and restore focus.
    const panel = host.querySelector<HTMLElement>('.journey-cosette__settings')!
    await act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(host.querySelector('.journey-cosette__settings')).toBeNull()
    expect(document.activeElement).toBe(settingsBtn)
  })

  test('Clippy mode cycles insistent messages and can be turned off directly', async () => {
    vi.useFakeTimers()
    await act(() => root.render(<JourneyCosette stage="gate" textOnly />))

    const settingsBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Réglages')!
    await act(() => settingsBtn.click())

    const clippyBtn = host.querySelector<HTMLButtonElement>('.journey-cosette__btn--clippy')!
    await act(() => clippyBtn.click())

    expect(host.querySelector('.journey-cosette')?.getAttribute('data-clippy')).toBe('true')
    expect(host.querySelector('.journey-cosette__badge')?.textContent).toBe('Mode Clippy')
    expect(host.querySelector('[role="status"]')?.textContent).toContain(CLIPPY_LINES[0])
    expect(loadCosettePreferences().clippy).toBe(true)

    await act(() => vi.advanceTimersByTime(8_000))
    expect(host.querySelector('[role="status"]')?.textContent).toContain(CLIPPY_LINES[1])

    const calmBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Calmer Cosette')!
    await act(() => calmBtn.click())
    expect(loadCosettePreferences().clippy).toBe(false)
    expect(host.querySelector('.journey-cosette__badge')).toBeNull()
  })
})
