/**
 * Test stage for Cosette's 3D components: no WebGL, but the real React Three Fiber reconciler.
 * - fakeRenderer(): what R3F needs from a WebGLRenderer (no GPU, records render calls).
 * - fakeGltf(): a tiny rigged model built with real three.js objects (bones, skinned mesh, clips).
 * - dreiMock(): useGLTF / useAnimations / Html / Sparkles stand-ins (spied, inspectable via `drei`).
 * This file never imports @react-three/fiber itself: tests that mock it can still load it.
 */
import * as THREE from 'three'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot as createDomRoot } from 'react-dom/client'
import { vi } from 'vitest'

export const CLIPS = ['idle', 'talk', 'think', 'point', 'celebrate', 'sleep', 'wake', 'appear', 'disappear'] as const

export function fakeRenderer(canvas: HTMLCanvasElement = document.createElement('canvas')) {
  return {
    domElement: canvas,
    render: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    getPixelRatio: () => 1,
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(800, 600),
    xr: { enabled: false, isPresenting: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), setAnimationLoop: vi.fn() },
    shadowMap: { enabled: false, type: THREE.PCFShadowMap, needsUpdate: false },
    info: { render: { calls: 3, triangles: 1200 } },
    outputColorSpace: THREE.SRGBColorSpace,
    toneMapping: THREE.NoToneMapping,
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  }
}

export interface FakeGltf {
  scene: THREE.Group
  animations: THREE.AnimationClip[]
  body: THREE.SkinnedMesh
  bones: Record<'root' | 'body' | 'float' | 'look' | 'head' | 'eye_L' | 'eye_R' | 'core', THREE.Bone>
}

/** a one-box "Cosette": the bones Mnemo3D drives, one skinned body, one short clip per animation */
export function fakeGltf(): FakeGltf {
  const make = (name: string, parent?: THREE.Object3D, y = 0) => {
    const b = new THREE.Bone()
    b.name = name
    b.position.y = y
    parent?.add(b)
    return b
  }
  const root = make('root')
  const body = make('body', root, 0.5)
  const float = make('float', body)
  const look = make('look', float, 0.3)
  const head = make('head', look, 0.1)
  const bones = {
    root, body, float, look, head,
    eye_L: make('eye_L', head),
    eye_R: make('eye_R', head),
    core: make('core', body),
  }
  bones.eye_L.position.x = -0.1
  bones.eye_R.position.x = 0.1
  const geo = new THREE.BoxGeometry(0.6, 1.2, 0.4)
  const n = geo.getAttribute('position').count
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4))
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial())
  mesh.name = 'Mnemo'
  mesh.add(root)
  mesh.bind(new THREE.Skeleton(Object.values(bones)))
  mesh.skeleton.update()
  const scene = new THREE.Group()
  scene.name = 'Scene'
  scene.add(mesh)
  const animations = CLIPS.map(
    (name) => new THREE.AnimationClip(name, 2, [new THREE.VectorKeyframeTrack('float.position', [0, 2], [0, 0, 0, 0, 0.1, 0])]),
  )
  return { scene, animations, body: mesh, bones }
}

type Props = Record<string, unknown>
type UseFrame = (cb: (state: unknown, delta: number) => void) => void

/** what the drei stand-ins saw: the model served, the animation actions, the overlays rendered */
export const drei = {
  gltf: fakeGltf(),
  /** plain record: vitest clears spies before each test, and preloading happens at import time */
  preloaded: [] as unknown[][],
  useGLTF: vi.fn(),
  mixer: null as THREE.AnimationMixer | null,
  actions: {} as Record<string, THREE.AnimationAction>,
  html: [] as HTMLElement[],
  reset() {
    this.gltf = fakeGltf()
    this.mixer = null
    this.actions = {}
    this.useGLTF.mockClear()
  },
}

/** vi.mock('@react-three/drei', async () => dreiMock((await import('@react-three/fiber')).useFrame)) */
export function dreiMock(useFrame: UseFrame) {
  const useGLTF = Object.assign(
    (...args: unknown[]) => {
      drei.useGLTF(...args)
      return drei.gltf
    },
    { preload: (...args: unknown[]) => drei.preloaded.push(args) },
  )

  function useAnimations(clips: THREE.AnimationClip[]) {
    const [api] = useState(() => {
      const mixer = new THREE.AnimationMixer(drei.gltf.scene)
      const actions: Record<string, THREE.AnimationAction> = {}
      for (const clip of clips) {
        const a = mixer.clipAction(clip)
        for (const m of ['play', 'reset', 'stop', 'crossFadeFrom', 'fadeIn', 'fadeOut'] as const) vi.spyOn(a, m)
        actions[clip.name] = a
      }
      drei.mixer = mixer
      drei.actions = actions
      return { actions, mixer, clips, names: clips.map((c) => c.name) }
    })
    useFrame((_, delta) => api.mixer.update(delta))
    return api
  }

  /** like drei's Html: its children live in a DOM root of their own, next to the canvas */
  function Html({ children }: { children?: ReactNode }) {
    const [el] = useState(() => document.createElement('div'))
    const [root] = useState(() => createDomRoot(el))
    useLayoutEffect(() => {
      el.dataset.html = ''
      document.body.append(el)
      drei.html.push(el)
      return () => {
        root.unmount()
        el.remove()
      }
    }, [el, root])
    useLayoutEffect(() => {
      root.render(children)
    })
    return null
  }

  function Sparkles({ count, speed }: Props) {
    return <group name="Sparkles" userData={{ count, speed }} />
  }

  return { useGLTF, useAnimations, Html, Sparkles }
}
