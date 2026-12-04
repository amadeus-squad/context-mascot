import { afterEach, expect, test, vi } from 'vitest'

vi.hoisted(() => {
  vi.stubEnv('VITE_COSETTE_VOICE', '')
  vi.stubEnv('VITE_COSETTE_VOICE_URL', '')
})

afterEach(() => vi.unstubAllGlobals())

test('without the voice settings Cosette stays silent and never loads a clip', async () => {
  const audio = vi.fn()
  vi.stubGlobal('Audio', audio)
  const { speak, speaking } = await import('../src/cosette/voice')
  speak(['hello'])
  expect(speaking()).toBe(false)
  expect(audio).not.toHaveBeenCalled()
})
