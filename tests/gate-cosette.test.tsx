import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import JourneyModel from '../src/cosette/JourneyModel'
import type { MnemoClip } from '../src/cosette/useMnemoStore'

const camera = vi.hoisted(() => ({ lookAt: vi.fn() }))

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, onCreated }: {
    children: ReactNode
    onCreated: (state: { camera: typeof camera }) => void
  }) => {
    onCreated({ camera })
    return <>{children}</>
  },
}))

vi.mock('../src/cosette/Mnemo3D', () => ({
  Mnemo3D: ({ clip, reducedMotion, onClipEnd }: {
    clip: MnemoClip
    reducedMotion: boolean
    onClipEnd: (clip: MnemoClip) => void
  }) => (
    <button type="button" data-clip={clip} data-reduced={reducedMotion} onClick={() => onClipEnd(clip)} />
  ),
}))

test('the gate frames Cosette and gives the model the reduced-motion preference', async () => {
  vi.useFakeTimers()
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    await act(() => root.render(<JourneyModel clips={['sleep', 'wake', 'talk', 'disappear']} progress={1} />))
    expect(camera.lookAt).toHaveBeenCalledWith(0, 0.55, 0)
    expect(host.querySelector('[data-clip="sleep"]')?.getAttribute('data-reduced')).toBe('true')
    await act(() => vi.advanceTimersByTime(2600))
    expect(host.querySelector('[data-clip="wake"]')).not.toBeNull()
    await act(() => host.querySelector<HTMLButtonElement>('[data-clip="wake"]')?.click())
    expect(host.querySelector('[data-clip="talk"]')).not.toBeNull()
    await act(() => vi.advanceTimersByTime(2400))
    await act(() => host.querySelector<HTMLButtonElement>('[data-clip="disappear"]')?.click())
    expect(host.querySelector('[data-clip="disappear"]')).not.toBeNull()
  } finally {
    await act(() => root.unmount())
    consoleError.mockRestore()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
