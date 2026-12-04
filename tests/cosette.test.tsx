import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { LINES, roundMeters } from '../src/cosette/lines'
import { KIND, bodyMaterial, makeHalos, makeUniforms, outlineMaterial, updateGlow } from '../src/cosette/mnemoLook'
import { MnemoHud } from '../src/cosette/MnemoHud'
import { placeAt } from '../src/cosette/places'
import { playerBus } from '../src/cosette/playerBus'
import { useFlight } from '../src/cosette/useFlight'
import { MEMORY_SPOTS, progressOf, useMnemoStore } from '../src/cosette/useMnemoStore'
import { useReducedMotion } from '../src/cosette/useReducedMotion'
import { speak, speaking, stopVoice, voiceBase } from '../src/cosette/voice'

vi.hoisted(() => vi.stubEnv('VITE_COSETTE_VOICE', 'on'))

vi.mock('../src/cosette/world', () => ({
  MEMORY_SPOTS: [[0, 1, 0], [10, 1, 0]],
  SLEEP_SPOT: [0, 0, 0],
  PLACES: [
    { key: 'sphere', x: 0, z: 0, r: 5 },
    { key: 'tower', x: 20, z: 0, r: 5 },
  ],
}))

const initial = useMnemoStore.getState()

class FakeAudio {
  static all: FakeAudio[] = []
  static refuse: string | null = null
  src: string
  preload = ''
  playbackRate = 0
  paused = true
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(src: string) {
    this.src = src
    FakeAudio.all.push(this)
  }
  play() {
    if (FakeAudio.refuse) return Promise.reject(new DOMException('no', FakeAudio.refuse))
    this.paused = false
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
  removeAttribute() {
    this.src = ''
  }
  load() {}
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Audio', FakeAudio)
  FakeAudio.all = []
  FakeAudio.refuse = null
  useMnemoStore.setState(initial, true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopVoice()
  vi.unstubAllGlobals()
})

const flush = () => act(() => Promise.resolve())

describe('lines', () => {
  test('static lines carry their own voice clip', () => {
    expect(LINES.hello.voice).toEqual(['hello'])
    expect(LINES.hello.text).toContain('Cosette')
  })

  test('templates chain fixed chunks and recorded numbers', () => {
    const got = LINES.got(2, 5)
    expect(got.text).toContain('(2/5)')
    expect(got.voice).toEqual(['got.0', 'n.2', 'got.1', 'n.5', 'got.2'])
    expect(LINES.nearest(1, 12.4).voice).toEqual(['nearestOne.0', 'n.12', 'nearestOne.1'])
    expect(LINES.nearest(3, 7).voice).toEqual(['nearestMany.0', 'n.3', 'nearestMany.1', 'n.7', 'nearestMany.2'])
  })

  test('a value that was not recorded leaves the line in text only', () => {
    expect(LINES.got(2, 999).voice).toBeNull()
    expect(roundMeters(143)).toBe(140)
    expect(roundMeters(42.6)).toBe(43)
  })

  test('places and barks pick their clips, never the same bark twice in a row', () => {
    expect(LINES.place('tower').voice).toEqual(['place.tower'])
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0)
    const a = LINES.bark('jump')
    const b = LINES.bark('jump')
    spy.mockRestore()
    expect(a.voice).toEqual(['bark.jump.0'])
    expect(b.voice).toEqual(['bark.jump.1'])
  })
})

describe('world', () => {
  test('each place of the world is announced once, when the player is near', () => {
    expect(placeAt(1, 1, new Set())).toBe('sphere')
    expect(placeAt(1, 1, new Set(['sphere']))).toBeNull()
    expect(placeAt(21, 0, new Set())).toBe('tower')
    expect(placeAt(50, 50, new Set())).toBeNull()
  })

  test('the player bus smooths speed and ignores teleports', () => {
    const up = new THREE.Vector3(0, 2, 0)
    playerBus.update(new THREE.Vector3(), up, 'walk', 0.1)
    expect(playerBus.ready).toBe(false)
    playerBus.update(new THREE.Vector3(1, 0, 0), up, 'walk', 0.1)
    expect(playerBus.ready).toBe(true)
    expect(playerBus.up.y).toBe(1)
    playerBus.update(new THREE.Vector3(2, 0.5, 0), up, 'walk', 0.1)
    expect(playerBus.speed).toBeGreaterThan(0)
    expect(playerBus.vUp).toBeGreaterThan(0)
    const speed = playerBus.speed
    playerBus.update(new THREE.Vector3(100, 0, 0), up, 'car', 0.1)
    expect(playerBus.speed).toBe(speed)
    expect(playerBus.controller).toBe('car')
    playerBus.update(new THREE.Vector3(100, 0, 0), up, 'car', 0.5)
    expect(playerBus.stillFor).toBe(0.5)
  })
})

describe('store', () => {
  test('memories, view, talk and warmth', () => {
    const st = useMnemoStore.getState()
    expect(st.collected).toHaveLength(MEMORY_SPOTS.length)
    st.collect(1)
    expect(progressOf(useMnemoStore.getState().collected)).toBe(0.5)
    st.toggleView()
    expect(useMnemoStore.getState().view).toBe('third')
    st.requestTalk()
    expect(useMnemoStore.getState().talkRequests).toBe(1)
    st.setWarmth(0.01)
    expect(useMnemoStore.getState().warmth).toBe(0)
    st.setWarmth(0.5)
    expect(useMnemoStore.getState().warmth).toBe(0.5)
    st.setPhase('hidden')
    expect(useMnemoStore.getState().phase).toBe('hidden')
  })

  test('a quiet Cosette keeps her answers but not her spontaneous lines', () => {
    const st = useMnemoStore.getState()
    st.toggleQuiet()
    st.say(LINES.nap)
    expect(useMnemoStore.getState().bubble).toBeNull()
    st.say(LINES.who, false)
    expect(useMnemoStore.getState().bubble?.text).toBe(LINES.who.text)
    st.dismiss()
    expect(useMnemoStore.getState().bubble).toBeNull()
  })
})

describe('voice', () => {
  test('the environment switches the voice on and says where the clips are', () => {
    expect(voiceBase({ BASE_URL: '/' })).toBeNull()
    expect(voiceBase({ BASE_URL: '/', VITE_COSETTE_VOICE: 'off' })).toBeNull()
    expect(voiceBase({ BASE_URL: '/app/', VITE_COSETTE_VOICE: 'on' })).toBe('/app/mnemo/voice/')
    expect(voiceBase({ VITE_COSETTE_VOICE: 'on' })).toBe('/mnemo/voice/')
    expect(voiceBase({ VITE_COSETTE_VOICE_URL: ' https://vps.example/voice ' })).toBe('https://vps.example/voice/')
    expect(voiceBase({ VITE_COSETTE_VOICE_URL: 'https://vps.example/voice/' })).toBe('https://vps.example/voice/')
  })

  test('a clip that fails to play leaves her silent', async () => {
    const play = vi.spyOn(FakeAudio.prototype, 'play').mockImplementation(() => Promise.reject(new Error('broken')))
    speak(['hello'])
    await vi.waitFor(() => expect(speaking()).toBe(false))
    play.mockRestore()
  })

  test('plays the clips of a line in a row, then stops', async () => {
    speak(['got.0', 'n.2'])
    expect(speaking()).toBe(true)
    expect(FakeAudio.all.map((a) => a.src)).toEqual(['/mnemo/voice/got.0.ogg', '/mnemo/voice/n.2.ogg'])
    FakeAudio.all[0]!.onended?.()
    expect(FakeAudio.all[1]!.paused).toBe(false)
    FakeAudio.all[1]!.onended?.()
    expect(speaking()).toBe(false)
  })

  test('a spontaneous line waits while she is speaking', () => {
    speak(['hello'])
    useMnemoStore.getState().say(LINES.nap)
    expect(useMnemoStore.getState().bubble).toBeNull()
    FakeAudio.all[0]!.onerror?.()
    expect(speaking()).toBe(false)
    speak([])
    expect(speaking()).toBe(false)
  })

  test('a refused autoplay speaks at the first key press', async () => {
    FakeAudio.refuse = 'NotAllowedError'
    act(() => root.render(<MnemoHud />))
    act(() => useMnemoStore.getState().say(LINES.hello, false))
    await flush()
    expect(speaking()).toBe(false)
    FakeAudio.refuse = null
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }))
    expect(speaking()).toBe(true)
  })

  test('a voice still waiting for a gesture is forgotten when the HUD goes away', async () => {
    FakeAudio.refuse = 'NotAllowedError'
    act(() => root.render(<MnemoHud />))
    act(() => useMnemoStore.getState().say(LINES.hello, false))
    await flush()
    act(() => root.render(<span />))
    FakeAudio.refuse = null
    const before = FakeAudio.all.length
    window.dispatchEvent(new PointerEvent('pointerdown'))
    expect(speaking()).toBe(false)
    expect(FakeAudio.all).toHaveLength(before)
  })
})

describe('HUD', () => {
  test('counts memories and drives Cosette from the keyboard and buttons', () => {
    act(() => root.render(<MnemoHud />))
    expect(host.textContent).toContain('Souvenirs 0/2')
    const key = (code: string, extra: KeyboardEventInit = {}) =>
      act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code, ...extra })))
    key('KeyE')
    expect(useMnemoStore.getState().talkRequests).toBe(1)
    key('KeyE', { ctrlKey: true })
    expect(useMnemoStore.getState().talkRequests).toBe(1)
    key('KeyM')
    expect(useMnemoStore.getState().quiet).toBe(true)
    expect(host.textContent).toContain('Muette')
    expect(host.querySelector('[aria-live]')?.textContent).toContain('Cosette :')
    key('KeyV')
    expect(host.textContent).toContain('3e personne')
    key('Escape')
    expect(useMnemoStore.getState().bubble).toBeNull()
    const buttons = host.querySelectorAll('button')
    act(() => buttons[0]!.click())
    act(() => buttons[1]!.click())
    act(() => buttons[2]!.click())
    expect(useMnemoStore.getState()).toMatchObject({ talkRequests: 2, quiet: false, view: 'first' })
    const input = document.createElement('input')
    host.append(input)
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })))
    expect(useMnemoStore.getState().talkRequests).toBe(2)
  })

  test('while she hides, the objective says how close the player is', () => {
    useMnemoStore.setState({ phase: 'hidden', warmth: 0.9 })
    act(() => root.render(<MnemoHud />))
    expect(host.textContent).toContain(LINES.hot.text)
    act(() => useMnemoStore.setState({ warmth: 0.5 }))
    expect(host.textContent).toContain(LINES.warm.text)
    act(() => useMnemoStore.setState({ warmth: 0 }))
    expect(host.textContent).toContain(LINES.hint.text)
  })
})

describe('look', () => {
  test('glow follows the restored memories and the heart beat', () => {
    const u = makeUniforms()
    updateGlow(u, 0, 0, false)
    const low = u.uEmiI.value[KIND.core]!
    updateGlow(u, 1, 1, false)
    expect(u.uEmiI.value[KIND.core]).toBeGreaterThan(low)
    updateGlow(u, 1, 0, true)
    expect(u.uEmiI.value[KIND.circuit]).toBeLessThan(3)
    expect(u.uProgress.value).toBe(1)
  })

  test('materials patch three.js shaders and halos are one point cloud', () => {
    const u = makeUniforms()
    const shader = () => ({
      uniforms: {},
      vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>',
    })
    const body = bodyMaterial(u)
    const s1 = shader()
    body.onBeforeCompile(s1 as never, {} as never)
    expect(s1.fragmentShader).toContain('uProgress')
    expect(body.customProgramCacheKey()).toBe('mnemo-toon')
    const outline = outlineMaterial(u)
    const s2 = shader()
    outline.onBeforeCompile(s2 as never, {} as never)
    expect(s2.vertexShader).toContain('uOutline')
    expect(outline.customProgramCacheKey()).toBe('mnemo-outline')
    const halos = makeHalos(3)
    expect(halos.geometry.getAttribute('size').count).toBe(3)
    expect(halos.raycast(new THREE.Raycaster(), [])).toBeUndefined()
  })
})

describe('motion', () => {
  function Flight({ reduced, out }: { reduced: boolean; out: { current: ReturnType<typeof useFlight> | null } }) {
    const ref = createRef<THREE.Group>() as { current: THREE.Group | null }
    ref.current = new THREE.Group()
    out.current = useFlight(ref, 0.5, reduced)
    return null
  }

  test('she hovers, banks and does tricks; still with reduced motion', () => {
    const out: { current: ReturnType<typeof useFlight> | null } = { current: null }
    act(() => root.render(<Flight reduced={false} out={out} />))
    const fly = out.current!
    const body = new THREE.Object3D()
    fly.update(0, 0.016, body, { busy: false })
    body.position.x = 1
    fly.update(0.1, 0.1, body, { busy: false })
    fly.trigger('spin')
    fly.update(0.2, 0.1, body, { busy: false })
    expect(fly.isBusy()).toBe(true)
    fly.update(2, 0.1, body, { busy: false })
    expect(fly.isBusy()).toBe(false)
    for (const t of ['flip', 'barrel'] as const) {
      fly.trigger(t)
      fly.update(3, 0.1, body, { busy: false })
      fly.update(5, 0.1, body, { busy: false })
    }
    fly.update(100, 0.1, body, { busy: false })
    expect(fly.isBusy()).toBe(true)

    act(() => root.render(<Flight reduced out={out} />))
    out.current!.update(0, 0.1, body, { busy: false })
    expect(out.current!.isBusy()).toBe(false)
  })

  test('reduced motion follows the system setting', () => {
    let matches = true
    vi.stubGlobal('matchMedia', () => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    function Probe() {
      return <span>{String(useReducedMotion())}</span>
    }
    act(() => root.render(<Probe />))
    expect(host.textContent).toBe('true')
    matches = false
    act(() => root.render(<Probe />))
  })
})
