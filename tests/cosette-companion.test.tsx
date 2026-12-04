import { act } from 'react'
import * as THREE from 'three'
import { advance, createRoot, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { drei, fakeRenderer } from './helpers/cosette-stage'
import type { Mnemo3DProps } from '../src/cosette/Mnemo3D'
import { LINES } from '../src/cosette/lines'
import { MnemoCompanion } from '../src/cosette/MnemoCompanion'
import { playerBus } from '../src/cosette/playerBus'
import { useMnemoStore } from '../src/cosette/useMnemoStore'

extend(THREE as never) // what <Canvas> does

/** what she shows: the props of her 3D body (Mnemo3D has its own tests) */
const probe = vi.hoisted(() => ({ props: null as Mnemo3DProps | null, voice: false }))

vi.mock('../src/cosette/Mnemo3D', () => ({
  Mnemo3D: (props: Mnemo3DProps) => {
    probe.props = props
    return <group name="MnemoBody" />
  },
}))
vi.mock('../src/cosette/voice', () => ({ speaking: () => probe.voice }))
vi.mock('../src/cosette/world', () => ({
  MEMORY_SPOTS: [[0, 1, -40], [40, 1, -40]],
  SLEEP_SPOT: [0, 0.45, 20],
  PLACES: [{ key: 'tower', x: 100, z: 0, r: 5 }],
}))
vi.mock('@react-three/drei', async () => {
  const { dreiMock } = await import('./helpers/cosette-stage')
  const { useFrame } = await import('@react-three/fiber')
  return dreiMock(useFrame)
})

const initial = useMnemoStore.getState()
const store = () => useMnemoStore.getState()
const bubble = () => store().bubble?.text
const clip = () => probe.props!.clip

let root: ReconcilerRoot<HTMLCanvasElement> | null = null
let three!: () => RootState
let now = 0

async function mount() {
  root = createRoot(document.createElement('canvas'))
  let s!: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>
  await act(async () => {
    await root!.configure({ gl: fakeRenderer() as never, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
    s = root!.render(<MnemoCompanion />)
  })
  three = () => s.getState()
}

async function unmount() {
  if (!root) return
  const r = root
  root = null
  await act(async () => r.unmount())
}

/** frames until `until` (seconds of her clock), 1/20 s each */
function runTo(until: number, dt = 0.05) {
  act(() => {
    while (now < until - 1e-9) {
      now = Math.min(until, now + dt)
      advance(now)
    }
  })
}

const her = () => three().scene.getObjectByName('MnemoBody')!.parent!.parent! // body ← flight group ← her group
const player = (x: number, y: number, z: number) => playerBus.pos.set(x, y, z)

function reducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  reducedMotion(false)
  drei.reset()
  useMnemoStore.setState(initial, true)
  probe.props = null
  probe.voice = false
  now = 0
  Object.assign(playerBus, { ready: true, controller: 'walk', stillFor: 0, speed: 0, vUp: 0 })
  playerBus.pos.set(0, 1, 0)
  playerBus.up.set(0, 1, 0)
})

afterEach(async () => {
  await unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const el of drei.html.splice(0)) el.remove()
})

/** past her entrance: the "appear" one-shot ends, the greeting is gone */
async function settle() {
  await mount()
  runTo(0.1)
  act(() => probe.props!.onClipEnd!('appear'))
  act(() => store().dismiss())
}

describe('Cosette follows the hero', () => {
  test('waits for the host world to report the player', async () => {
    playerBus.ready = false
    await mount()
    runTo(1)
    expect(clip()).toBe('appear')
    expect(store().bubble).toBeNull()
  })

  test('appears, says hello, then gives the tip a little later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    expect(clip()).toBe('appear')
    runTo(0.1)
    expect(bubble()).toBe(LINES.hello.text)
    act(() => store().dismiss())
    act(() => vi.advanceTimersByTime(11000))
    expect(bubble()).toBe(LINES.howto.text)
  })

  test('a tip still pending when she leaves is never said', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    runTo(0.1)
    act(() => store().dismiss())
    await unmount()
    act(() => vi.advanceTimersByTime(20000))
    expect(store().bubble).toBeNull()
  })

  test('first person: flies in front of the eyes, on the right, and hides the hero body', async () => {
    const hero = new THREE.Object3D()
    hero.name = 'Mannequin'
    await settle()
    act(() => three().scene.add(hero))
    runTo(3)
    const cam = three().camera
    const p = her().position
    expect(p.z).toBeLessThan(cam.position.z - 1.5) // in front (the camera looks down -Z)
    expect(p.x).toBeGreaterThan(cam.position.x) // on the right
    expect(hero.visible).toBe(false)
    expect(probe.props!.lookTarget).toEqual(cam.position) // she looks at the player's eyes
    expect(clip()).toBe('idle')

    act(() => store().toggleView())
    runTo(4)
    expect(hero.visible).toBe(true)
    expect(her().position.distanceTo(new THREE.Vector3(1.05, 1.05, 0))).toBeLessThan(0.3) // beside the head
    const look = probe.props!.lookTarget!
    expect(look.y).toBeCloseTo(1.35) // third person: looks at the hero
  })

  test('the camera controls follow the view (close in first person, orbiting in third)', async () => {
    const controls = { minDistance: 0, maxDistance: 0, dollyTo: vi.fn(() => Promise.resolve()) }
    await settle()
    await act(async () => three().set({ controls: controls as never }))
    expect(controls).toMatchObject({ minDistance: 0.02, maxDistance: 0.02 })
    expect(controls.dollyTo).toHaveBeenLastCalledWith(0.02, false)
    await act(async () => store().toggleView())
    expect(controls).toMatchObject({ minDistance: 1.5, maxDistance: 12 })
    expect(controls.dollyTo).toHaveBeenLastCalledWith(4.5, true)
  })

  test('in a vehicle she says so once and thinks', async () => {
    await settle()
    playerBus.controller = 'car'
    runTo(0.5)
    expect(bubble()).toBe(LINES.vehicle.text)
    act(() => store().dismiss())
    runTo(10)
    expect(clip()).toBe('think')
  })

  test('far behind in third person: vanishes and reappears by the hero', async () => {
    await settle()
    act(() => store().toggleView())
    runTo(1)
    player(60, 1, 0)
    runTo(1.1)
    expect(clip()).toBe('disappear')
    const replay = probe.props!.replay!
    runTo(2) // no catching up while she vanishes
    expect(her().position.x).toBeLessThan(10)
    act(() => probe.props!.onClipEnd!('wake')) // not the running one-shot: ignored
    expect(clip()).toBe('disappear')
    act(() => probe.props!.onClipEnd!('disappear'))
    expect(her().position.x).toBeGreaterThan(55)
    expect(clip()).toBe('appear')
    expect(probe.props!.replay).toBe(replay + 1)
    expect(bubble()).toBe(LINES.back.text)
  })

  test('with reduced motion she never vanishes: she is simply there, still', async () => {
    reducedMotion(true)
    await settle()
    act(() => store().toggleView())
    player(60, 1, 0)
    runTo(1)
    expect(clip()).not.toBe('disappear')
    expect(her().position.x).toBeCloseTo(61.05)
    expect(probe.props!.reducedMotion).toBe(true)
    const flight = three().scene.getObjectByName('MnemoBody')!.parent!
    expect(flight.rotation.x).toBe(0)
  })
})

describe('memories', () => {
  test('walking through a memory relights it: she celebrates, counts, then all found', async () => {
    await settle()
    expect(three().scene.getObjectsByProperty('type', 'Mesh').length).toBe(4) // 2 orbs × (core + ring)
    player(0, 1, -40)
    runTo(0.5)
    expect(store().collected).toEqual([true, false])
    expect(bubble()).toBe(LINES.got(1, 2).text)
    expect(clip()).toBe('celebrate')
    expect(probe.props!.progress).toBe(0.5)
    expect(three().scene.getObjectsByProperty('type', 'Mesh').length).toBe(2)
    player(40, 1, -40)
    runTo(1)
    expect(bubble()).toBe(LINES.all.text)
    runTo(4.5)
    expect(clip()).toBe('celebrate')
    runTo(6)
    expect(clip()).not.toBe('celebrate')
  })

  test('asked (E / click), she points at the nearest memory; all found, she says so', async () => {
    await settle()
    act(() => probe.props!.onActivate!({ stopPropagation: vi.fn() } as never))
    expect(store().talkRequests).toBe(1)
    expect(bubble()).toBe(LINES.nearest(2, 40).text)
    runTo(0.5)
    expect(clip()).toBe('point')
    runTo(5)
    expect(clip()).not.toBe('point')

    act(() => useMnemoStore.setState({ collected: [true, true] }))
    act(() => store().requestTalk())
    expect(bubble()).toBe(LINES.done.text)
  })

  test('orbs bob and spin, lit and sparkling once she follows; still with reduced motion', async () => {
    await settle()
    const orb = three().scene.getObjectsByProperty('type', 'Mesh')[0]!.parent!
    runTo(1)
    const y = orb.position.y
    runTo(1.5)
    expect(orb.position.y).not.toBe(y)
    expect(orb.getObjectByName('Sparkles')).toBeDefined()
    const mat = (orb.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial
    expect(mat.emissiveIntensity).toBe(2.4)

    await unmount()
    reducedMotion(true)
    await settle()
    const still = three().scene.getObjectsByProperty('type', 'Mesh')[0]!.parent!
    runTo(1)
    expect(still.position.y).toBe(1)
    expect(still.getObjectByName('Sparkles')).toBeUndefined()
  })
})

describe('hide and seek', () => {
  test('asleep in her hiding place: warmer as the player nears, wakes when found', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    useMnemoStore.setState({ phase: 'hidden' })
    player(0, 1, -10)
    await mount()
    runTo(0.2)
    expect(her().position.toArray()).toEqual([0, 0.45, 20])
    expect(three().scene.getObjectByName('Sparkles')?.userData.speed).toBe(0.35)
    const d = Math.hypot(0.55, 30) // from her bed to the player
    expect(store().warmth).toBeCloseTo(1 - (d - 3.2) / 30)

    act(() => store().requestTalk()) // asked while hidden: only the hint
    expect(bubble()).toBe(LINES.hint.text)

    player(0, 1, -40) // touching a faded memory before finding her
    runTo(0.4)
    expect(bubble()).toBe(LINES.faded.text)
    expect(store().collected).toEqual([false, false])

    playerBus.controller = 'car' // a vehicle does not wake her
    player(0, 1, 19)
    runTo(0.6)
    expect(store().phase).toBe('hidden')

    playerBus.controller = 'walk'
    runTo(0.65) // the frame she is found
    expect(store()).toMatchObject({ phase: 'following', warmth: 1 })
    expect(clip()).toBe('wake')
    expect(bubble()).toBe(LINES.wake.text)
    act(() => store().dismiss())
    act(() => vi.advanceTimersByTime(9000))
    expect(bubble()).toBe(LINES.howto.text)
  })
})

describe('speech', () => {
  test('a text bubble hides after its reading time; a voiced one stays while she speaks', async () => {
    await settle()
    runTo(1)
    act(() => store().say({ text: 'Bonjour', voice: null }, false)) // text only: a reading-time estimate
    runTo(1.2)
    expect(clip()).toBe('talk')
    runTo(1 + 1.6 + 1.5 - 0.1)
    expect(bubble()).toBe('Bonjour')
    runTo(1 + 1.6 + 1.5 + 0.2)
    expect(store().bubble).toBeNull()
    expect(clip()).toBe('idle')

    probe.voice = true
    act(() => store().say(LINES.nap, false))
    runTo(20)
    expect(bubble()).toBe(LINES.nap.text) // never hidden mid-sentence
    expect(clip()).toBe('talk')
    probe.voice = false
    runTo(20.5)
    expect(bubble()).toBe(LINES.nap.text)
    runTo(21.4)
    expect(store().bubble).toBeNull() // gone shortly after the voice ends
  })

  test('the bubble shows above her and its OK button closes it', async () => {
    await settle()
    act(() => store().say(LINES.who, false))
    await act(async () => {})
    const html = drei.html.at(-1)!
    expect(html.querySelector('.mnemoBubbleText')?.textContent).toBe(LINES.who.text)
    act(() => html.querySelector('button')!.click())
    expect(store().bubble).toBeNull()
  })

  test('quick reactions: a jump, a hard landing, running fast', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    await settle()
    runTo(1)
    playerBus.vUp = 4
    runTo(1.1)
    expect(store().bubble!.voice![0]).toMatch(/^bark\.jump\./)
    playerBus.vUp = -12
    runTo(1.5)
    playerBus.vUp = 0
    runTo(1.6)
    expect(store().bubble!.voice![0]).toMatch(/^bark\.land\./)
    playerBus.speed = 10
    runTo(3)
    expect(store().bubble!.voice![0]).toMatch(/^bark\.fast\./)
    const id = store().bubble!.id
    runTo(4) // not again so soon
    expect(store().bubble!.id).toBe(id)
  })

  test('a small landing or a jump in a vehicle says nothing', async () => {
    await settle()
    playerBus.controller = 'car'
    runTo(0.5)
    act(() => store().dismiss())
    playerBus.vUp = 5
    runTo(0.6)
    expect(store().bubble).toBeNull()
    playerBus.controller = 'walk'
    runTo(0.7)
    act(() => store().dismiss())
    playerBus.vUp = -2
    runTo(0.8)
    playerBus.vUp = 0
    runTo(0.9)
    expect(store().bubble).toBeNull()
  })

  test('a memory nearby, a new place, then small talk on a long silent walk', async () => {
    await settle()
    player(0, 1, -34) // 6 m from a memory
    runTo(1.5)
    expect(bubble()).toBe(LINES.place('nearMemory').text)
    act(() => store().dismiss())
    player(100, 1, 0)
    runTo(3)
    expect(bubble()).toBe(LINES.place('tower').text)
    act(() => store().dismiss())
    runTo(10)
    expect(store().bubble).toBeNull() // each place once
    runTo(20)
    expect(store().bubble!.voice![0]).toMatch(/^bark\.chatter\./)
  })

  test('a quiet Cosette keeps her spontaneous lines and gestures to herself', async () => {
    await settle()
    act(() => store().toggleQuiet())
    playerBus.stillFor = 9
    runTo(40) // past the time she would show the way
    expect(store().bubble).toBeNull()
    expect(clip()).toBe('idle')
  })
})

describe('rest', () => {
  test('left alone, she shows the way, then naps and wakes when the hero moves', async () => {
    playerBus.stillFor = 9 // standing still: no small talk
    await settle()
    runTo(34.9)
    expect(store().bubble).toBeNull() // the first tip waits a while
    runTo(35.2)
    expect(bubble()).toBe(LINES.nearest(2, 40).text)
    expect(clip()).toBe('point')
    act(() => store().dismiss())
    playerBus.stillFor = 31
    runTo(36)
    expect(bubble()).toBe(LINES.nap.text)
    act(() => store().dismiss())
    runTo(40)
    expect(clip()).toBe('sleep')
    expect(probe.props!.dim).toBe(true)
    playerBus.stillFor = 0
    runTo(40.1)
    expect(clip()).toBe('wake')
  })
})

describe('dev handle', () => {
  test('exposes her state for the browser checks, removed when she leaves', async () => {
    const hero = new THREE.Object3D()
    hero.name = 'Mannequin'
    await settle()
    runTo(1)
    const w = window as unknown as { __mnemo?: Record<string, () => unknown> }
    const h = w.__mnemo!
    expect(h.clip!()).toBe('idle')
    expect(h.pos!()).toHaveLength(3)
    expect(typeof h.flip!()).toBe('number')
    const cam = h.cam!() as { p: number[]; d: number[] }
    expect(cam.p).toEqual([0, 0, 5])
    expect(cam.d[2]).toBeCloseTo(-1)
    expect(h.heroVisible!()).toBeNull()
    act(() => three().scene.add(hero))
    expect(h.heroVisible!()).toBe(true)
    await unmount()
    expect(w.__mnemo).toBeUndefined()
  })
})
