import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

class SilentAudio {
  static srcs: string[] = []
  preload = ''
  playbackRate = 0
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(src: string) {
    SilentAudio.srcs.push(src)
  }
  play() {
    return Promise.resolve()
  }
  pause() {}
  removeAttribute() {}
  load() {}
}

async function voiceWith(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  vi.stubGlobal('Audio', SilentAudio)
  SilentAudio.srcs = []
  vi.resetModules()
  return import('../src/cosette/voice')
}

test('VITE_COSETTE_VOICE_URL switches the voice on and serves the clips from that place', async () => {
  const { speak, speaking, stopVoice } = await voiceWith({ VITE_COSETTE_VOICE: '', VITE_COSETTE_VOICE_URL: 'https://vps.example/cosette/voice' })
  speak(['hello', 'n.2'])
  expect(speaking()).toBe(true)
  expect(SilentAudio.srcs).toEqual(['https://vps.example/cosette/voice/hello.ogg', 'https://vps.example/cosette/voice/n.2.ogg'])
  stopVoice()
  expect(speaking()).toBe(false)
})

test('VITE_COSETTE_VOICE=on serves the clips with the site', async () => {
  const { speak, stopVoice } = await voiceWith({ VITE_COSETTE_VOICE: 'on', VITE_COSETTE_VOICE_URL: '' })
  speak(['hello'])
  expect(SilentAudio.srcs).toEqual(['/mnemo/voice/hello.ogg'])
  stopVoice()
})

test('any other value keeps her silent', async () => {
  const { speak, speaking } = await voiceWith({ VITE_COSETTE_VOICE: 'yes', VITE_COSETTE_VOICE_URL: '  ' })
  speak(['hello'])
  expect(speaking()).toBe(false)
  expect(SilentAudio.srcs).toEqual([])
})

test('the bundled museum hint plays by default on request and stops when the hint changes', async () => {
  const { speaking } = await voiceWith({ VITE_COSETTE_VOICE: undefined, VITE_COSETTE_VOICE_URL: undefined })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { JourneyCosette } = await import('../src/cosette/JourneyCosette')
  const host = document.createElement('div')
  const root = createRoot(host)

  try {
    await act(() => root.render(createElement(JourneyCosette, {
      stage: 'discovery', lineId: 'discovery-reveal', textOnly: true,
    })))
    expect(host.querySelector('[role="status"]')?.textContent).toContain('« Interagir »')
    expect(SilentAudio.srcs).toEqual([])
    host.querySelector('button')!.click()
    expect(speaking()).toBe(true)
    expect(SilentAudio.srcs).toEqual(['/mnemo/voice/journey.discovery-reveal.ogg'])

    await act(() => root.render(createElement(JourneyCosette, {
      stage: 'discovery', lineId: 'discovery-skip', textOnly: true,
    })))
    expect(speaking()).toBe(false)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('« Passer »')
    host.querySelector('button')!.click()
    expect(SilentAudio.srcs.at(-1)).toBe('/mnemo/voice/journey.discovery-skip.ogg')
  } finally {
    await act(() => root.unmount())
  }
  expect(speaking()).toBe(false)
})
