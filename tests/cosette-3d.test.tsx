import { act, createRef } from 'react'
import * as THREE from 'three'
import { advance, createRoot, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { drei, fakeRenderer } from './helpers/cosette-stage'
import { Mnemo3D, type Mnemo3DProps } from '../src/cosette/Mnemo3D'
import type { LookUniforms } from '../src/cosette/mnemoLook'

vi.mock('@react-three/drei', async () => {
  const { dreiMock } = await import('./helpers/cosette-stage')
  const { useFrame } = await import('@react-three/fiber')
  return dreiMock(useFrame)
})

extend(THREE as never) // what <Canvas> does: every three.js class usable as an element

type Stage = { root: ReconcilerRoot<HTMLCanvasElement>; state: () => RootState; t: number }
let stage: Stage | null = null

async function mount(props: Partial<Mnemo3DProps> = {}, ref?: React.Ref<THREE.Group>) {
  const root = createRoot(document.createElement('canvas'))
  let store!: ReturnType<typeof root.render>
  await act(async () => {
    await root.configure({ gl: fakeRenderer() as never, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
    store = root.render(<Mnemo3D clip="idle" progress={0} {...props} ref={ref} />)
  })
  stage = { root, state: () => store.getState(), t: 0 }
  return stage
}

async function rerender(props: Partial<Mnemo3DProps>) {
  await act(async () => {
    stage!.root.render(<Mnemo3D clip="idle" progress={0} {...props} />)
  })
}

/** n frames of dt seconds (R3F frameloop "never": the timestamp is the clock time) */
function frames(n = 1, dt = 1 / 30) {
  act(() => {
    for (let i = 0; i < n; i++) {
      stage!.t += dt
      advance(stage!.t)
    }
  })
}

const uniforms = () => drei.gltf.body.userData.look as LookUniforms
const halos = () => drei.gltf.scene.getObjectByName('MnemoHalos') as THREE.Points
const handlers = () => (drei.gltf.scene as unknown as { __r3f: { handlers: Record<string, (e: unknown) => void> } }).__r3f.handlers

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  drei.reset()
})

afterEach(async () => {
  if (stage) await act(async () => stage!.root.unmount())
  stage = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.style.cursor = ''
})

describe('Mnemo3D setup', () => {
  test('preloads the local GLB with the local Draco decoder (no CDN)', () => {
    expect(drei.preloaded).toContainEqual(['/mnemo/mnemo.glb', '/draco/'])
  })

  test('dresses the model once: toon body, outline twin, halos; forwards the ref to her group', async () => {
    const ref = createRef<THREE.Group>()
    await mount({}, ref)
    expect(drei.useGLTF).toHaveBeenCalledWith('/mnemo/mnemo.glb', '/draco/')
    const { body, scene } = drei.gltf
    expect((body.material as THREE.Material).name).toBe('M_MnemoToon')
    expect(body.castShadow).toBe(true)
    expect(body.geometry.getAttribute('kindAttr')).toBe(body.geometry.getAttribute('uv'))
    const outline = scene.getObjectByName('MnemoOutline') as THREE.SkinnedMesh
    expect(outline.skeleton).toBe(body.skeleton)
    expect(outline.boundingSphere).toBe(body.boundingSphere)
    expect(outline.raycast(new THREE.Raycaster(), [])).toBeUndefined()
    expect(halos().geometry.getAttribute('position').count).toBe(3)
    expect(ref.current).toBeInstanceOf(THREE.Group)
    expect(ref.current!.children[0]).toBe(scene)

    // the GLB is cached by useGLTF: a second Cosette reuses the dressing instead of doubling it
    await act(async () => stage!.root.unmount())
    await mount()
    let outlines = 0
    scene.traverse((o) => { if (o.name === 'MnemoOutline') outlines++ })
    expect(outlines).toBe(1)
    expect(scene.children.filter((o) => o.name === 'MnemoHalos')).toHaveLength(1)
  })
})

describe('Mnemo3D clips', () => {
  test('loops idle, plays one-shots once and crossfades between them; replay restarts the same clip', async () => {
    await mount({ clip: 'idle' })
    const { idle, wake } = drei.actions
    expect(idle!.play).toHaveBeenCalled()
    expect(idle!.loop).toBe(THREE.LoopRepeat)
    expect(idle!.clampWhenFinished).toBe(false)

    await rerender({ clip: 'wake' })
    expect(wake!.loop).toBe(THREE.LoopOnce)
    expect(wake!.clampWhenFinished).toBe(true)
    expect(wake!.crossFadeFrom).toHaveBeenCalledWith(idle, 0.35, false)

    const resets = vi.mocked(wake!.reset).mock.calls.length
    await rerender({ clip: 'wake', replay: 1 })
    expect(wake!.reset).toHaveBeenCalledTimes(resets + 1)
    expect(wake!.crossFadeFrom).toHaveBeenCalledTimes(1) // same action: no fade onto itself
  })

  test('reduced motion holds one still frame and ends one-shots at once', async () => {
    const onClipEnd = vi.fn()
    await mount({ clip: 'celebrate', reducedMotion: true, onClipEnd })
    const { celebrate, appear, idle } = drei.actions
    expect(celebrate!.paused).toBe(true)
    expect(celebrate!.time).toBeCloseTo(0.25 * 2)

    await rerender({ clip: 'idle', reducedMotion: true, onClipEnd })
    expect(idle!.time).toBe(0) // no still frame listed: the first one
    expect(celebrate!.stop).toHaveBeenCalled()
    expect(idle!.crossFadeFrom).not.toHaveBeenCalled()

    await rerender({ clip: 'appear', reducedMotion: true, onClipEnd })
    expect(appear!.time).toBe(2)
    expect(appear!.paused).toBe(true)
    await act(async () => {})
    expect(onClipEnd).toHaveBeenCalledWith('appear')
  })

  test('reports the end of a clip from the mixer, and stops listening once gone', async () => {
    const onClipEnd = vi.fn()
    await mount({ clip: 'wake', onClipEnd })
    const mixer = drei.mixer!
    mixer.dispatchEvent({ type: 'finished', action: drei.actions.wake! } as never)
    expect(onClipEnd).toHaveBeenCalledWith('wake')
    await act(async () => stage!.root.unmount())
    stage = null
    mixer.dispatchEvent({ type: 'finished', action: drei.actions.wake! } as never)
    expect(onClipEnd).toHaveBeenCalledTimes(1)
  })

  test('a model without the requested clip keeps the current one', async () => {
    drei.gltf.animations = drei.gltf.animations.filter((c) => c.name !== 'think')
    await mount({ clip: 'idle' })
    await rerender({ clip: 'think' })
    expect(drei.actions.idle!.isRunning()).toBe(true)
  })
})

describe('Mnemo3D per frame', () => {
  test('glow, heart, outline width and halo size follow progress, camera and canvas', async () => {
    await mount({ progress: 1 })
    frames(30)
    const u = uniforms()
    expect(u.uTime.value).toBeCloseTo(1, 5)
    expect(u.uWave.value).toBe(1)
    expect(u.uFlow.value).toBe(1)
    expect(u.uProgress.value).toBeGreaterThan(0.9) // eased towards the new progress
    const fov = (stage!.state().camera as THREE.PerspectiveCamera).fov
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)
    expect(u.uOutline.value).toBeCloseTo((1.6 * k) / 600)
    expect((halos().material as THREE.ShaderMaterial).uniforms.uScale!.value).toBeCloseTo(600 / k)
    // halos sit on their bones (eyes, core), slightly in front
    const pos = halos().geometry.getAttribute('position')
    const eye = drei.gltf.bones.eye_L.getWorldPosition(new THREE.Vector3())
    expect(pos.getX(0)).toBeCloseTo(eye.x)
    expect(pos.getZ(0)).toBeCloseTo(eye.z + 0.04)
    expect(drei.mixer!.timeScale).toBe(1)
  })

  test('asleep: dimmer halos and a slower heart', async () => {
    await mount({ clip: 'sleep', dim: true, progress: 0.5 })
    frames(3)
    const dimAlpha = halos().geometry.getAttribute('alpha').getX(2)
    await act(async () => stage!.root.unmount())
    drei.reset()
    await mount({ clip: 'idle', progress: 0.5 })
    frames(3)
    expect(halos().geometry.getAttribute('alpha').getX(2)).toBeGreaterThan(dimAlpha)
  })

  test('she blinks now and then, never asleep or with reduced motion', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0) // first blink after 2 s
    await mount({ clip: 'idle' })
    const eye = drei.gltf.bones.eye_L
    let closed = 1
    for (let i = 0; i < 80; i++) {
      eye.scale.set(1, 1, 1)
      frames(1, 1 / 30)
      closed = Math.min(closed, eye.scale.y)
    }
    expect(closed).toBeLessThan(0.5)

    for (const props of [{ clip: 'sleep' as const }, { clip: 'idle' as const, reducedMotion: true }]) {
      await act(async () => stage!.root.unmount())
      drei.reset()
      await mount(props)
      let min = 1
      for (let i = 0; i < 80; i++) {
        drei.gltf.bones.eye_L.scale.set(1, 1, 1)
        frames(1, 1 / 30)
        min = Math.min(min, drei.gltf.bones.eye_L.scale.y)
      }
      expect(min).toBe(1)
    }
  })

  test('the cape lags behind her moves, the extra layers fade out with reduced motion', async () => {
    await mount()
    frames(2)
    const group = drei.gltf.scene.parent!
    for (let i = 0; i < 5; i++) {
      group.position.x += 0.2
      frames(1)
    }
    expect(uniforms().uSway.value.x).toBeLessThan(0) // pulled opposite to a move to the right

    await rerender({ reducedMotion: true, progress: 1 })
    frames(1)
    expect(uniforms().uProgress.value).toBe(1) // no easing with reduced motion
    frames(60, 0.1)
    expect(uniforms().uWave.value).toBeLessThan(0.01)
    expect(uniforms().uSway.value.length()).toBeLessThan(0.001)
  })

  test('off screen: the mixer pauses and the layers stop', async () => {
    await mount({ position: [0, 0, 50] }) // behind the camera
    frames(1) // world matrices are only known after a first frame
    const t = uniforms().uTime.value
    frames(5)
    expect(drei.mixer!.timeScale).toBe(0)
    expect(uniforms().uTime.value).toBe(t)
  })

  test('the head turns towards a target, within a comfortable angle, and back to rest', async () => {
    const look = () => drei.gltf.bones.look.quaternion
    const rest = look().clone()
    await mount({ lookTarget: new THREE.Vector3(0.5, 0.8, 5) })
    frames(60)
    const small = look().angleTo(rest)
    expect(small).toBeGreaterThan(0.05)
    expect(small).toBeLessThan(THREE.MathUtils.degToRad(38))

    await rerender({ lookTarget: new THREE.Vector3(50, 0.8, 0) }) // far to her side: clamped
    frames(120)
    expect(look().angleTo(rest)).toBeCloseTo(THREE.MathUtils.degToRad(38), 2)

    await rerender({ lookTarget: null, reducedMotion: true })
    frames(1)
    expect(look().angleTo(rest)).toBeCloseTo(0, 5)
  })

  test('a model without a look bone still animates', async () => {
    const look = drei.gltf.bones.look
    look.name = 'neck'
    await mount({ lookTarget: new THREE.Vector3(1, 1, 5) })
    frames(5)
    expect(uniforms().uTime.value).toBeGreaterThan(0)
  })
})

describe('Mnemo3D pointer', () => {
  test('click activates her; hovering shows a pointer that never outlives her', async () => {
    const onActivate = vi.fn()
    await mount({ onActivate })
    handlers().onClick!({ stopPropagation() {} })
    expect(onActivate).toHaveBeenCalledTimes(1)
    handlers().onPointerOver!({})
    expect(document.body.style.cursor).toBe('pointer')
    handlers().onPointerOut!({})
    expect(document.body.style.cursor).toBe('')

    document.body.style.cursor = 'grab' // someone else's cursor: left alone on unmount
    await act(async () => stage!.root.unmount())
    expect(document.body.style.cursor).toBe('grab')

    await mount({ onActivate })
    handlers().onPointerOver!({})
    await act(async () => stage!.root.unmount())
    stage = null
    expect(document.body.style.cursor).toBe('')
  })
})
