import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import type { RootState } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { drei as Drei } from './helpers/cosette-stage'

/** every React DOM root the page creates (to unmount it), and what the page gave its <Canvas> */
const page = vi.hoisted(() => ({
  roots: [] as Root[],
  canvas: [] as Record<string, unknown>[],
  three: null as RootState | null,
  /** the drei stand-ins' record, kept from the first (and only) time the mock is built */
  drei: null as typeof Drei | null,
}))

vi.mock('react-dom/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...real,
    createRoot: (...args: Parameters<typeof real.createRoot>) => {
      const root = real.createRoot(...args)
      page.roots.push(root)
      return root
    },
  }
})

/** <Canvas> without WebGL: a plain div + canvas, its children rendered by the real R3F reconciler on a fake renderer */
vi.mock('@react-three/fiber', async (importOriginal) => {
  const real = await importOriginal<typeof import('@react-three/fiber')>()
  const React = await import('react')
  const { fakeRenderer } = await import('./helpers/cosette-stage')
  real.extend(THREE as never)
  function Canvas({ children, frameloop, camera, onCreated, ...rest }: Record<string, unknown> & { children?: React.ReactNode }) {
    page.canvas.push({ frameloop, camera, ...rest })
    const ref = React.useRef<HTMLCanvasElement>(null)
    const root = React.useRef<ReturnType<typeof real.createRoot> | null>(null)
    const [gl] = React.useState(() => fakeRenderer())
    React.useInsertionEffect(() => () => {
      root.current?.unmount()
      root.current = null
    }, [])
    React.useLayoutEffect(() => {
      root.current ??= real.createRoot(ref.current!)
      void root.current.configure({
        gl: gl as never,
        frameloop: frameloop as 'always',
        camera: camera as never,
        dpr: 1,
        size: { width: 800, height: 600, top: 0, left: 0 },
        onCreated: (state) => {
          page.three = state
          ;(onCreated as (s: RootState) => void)(state)
        },
      })
      root.current.render(children)
    })
    return <div className="r3fCanvas"><canvas ref={ref} /></div>
  }
  return { ...real, Canvas }
})

vi.mock('@react-three/drei', async () => {
  const { dreiMock, drei } = await import('./helpers/cosette-stage')
  const { useFrame } = await import('@react-three/fiber')
  page.drei = drei
  return dreiMock(useFrame)
})

const html = readFileSync(resolve('src/cosette/viewer.html'), 'utf8')
let drei: typeof Drei
let raf: Map<number, FrameRequestCallback>
let clock = 0

/** opens src/cosette/viewer.html?<search>: its body, then its module script */
async function open(search: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const script = doc.querySelector('script[type="module"]')!
  expect(script.getAttribute('src')).toBe('./viewer/main.tsx')
  script.remove()
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)))
  history.replaceState(null, '', `/src/cosette/viewer.html${search}`)
  vi.resetModules()
  await act(async () => {
    await import('../src/cosette/viewer/main')
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
  })
  drei = page.drei!
}

function frame(ms: number) {
  clock += ms
  const due = [...raf.values()]
  raf.clear()
  act(() => due.forEach((cb) => cb(clock)))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  raf = new Map()
  let next = 1
  clock = 1000
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    raf.set(next, cb)
    return next++
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => raf.delete(id)))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  page.canvas = []
  page.three = null
})

afterEach(async () => {
  await act(async () => page.roots.splice(0).forEach((r) => r.unmount()))
  delete window.__viewer
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('step mode: a still canvas driven frame by frame from the page, for exact recordings', async () => {
  await open('?step=1&move=1&reduced=1&clip=talk&progress=0.3')
  const props = page.canvas.at(-1)!
  expect(props).toMatchObject({ frameloop: 'never', gl: { antialias: true, preserveDrawingBuffer: true }, camera: { fov: 30 } })
  expect(document.querySelector('#root .r3fCanvas canvas')).not.toBeNull()

  const state = page.three!
  const dir = state.camera.getWorldDirection(new THREE.Vector3())
  const toTarget = new THREE.Vector3(0, 0.55, 0).sub(state.camera.position).normalize()
  expect(dir.angleTo(toTarget)).toBeLessThan(1e-6) // framed on her body
  expect(state.scene.background).toBeInstanceOf(THREE.Color)

  // her clip from the URL, held still (reduced=1)
  expect(drei.actions.talk!.play).toHaveBeenCalled()
  expect(drei.actions.talk!.paused).toBe(true)

  const v = window.__viewer!
  act(() => v.step(0.5))
  act(() => v.step(0.5))
  expect(state.clock.elapsedTime).toBeCloseTo(1) // seconds, like a running clock
  const rig = drei.gltf.scene.parent!.parent! // Mnemo3D's group ← the viewer's moving group
  expect(rig.position.x).toBeCloseTo(Math.sin(1.3) * 0.6) // move=1: side to side
  expect(v.stats()).toEqual({ calls: 3, triangles: 1200 })
  expect(document.getElementById('hud')!.textContent).toBe('') // no live counter while stepping

  act(() => v.setClip('wake'))
  expect(drei.actions.wake!.play).toHaveBeenCalled()
})

test('live mode: idle by default, still in place, with fps and draw calls in the corner', async () => {
  await open('')
  const props = page.canvas.at(-1)!
  expect(props).toMatchObject({ frameloop: 'always', gl: { preserveDrawingBuffer: false } })
  expect(drei.actions.idle!.play).toHaveBeenCalled()
  expect(drei.actions.idle!.paused).toBe(false)

  const hud = document.getElementById('hud')!
  for (let i = 0; i < 30; i++) frame(40)
  expect(hud.textContent).toBe('25 fps · 3 draw calls · 1200 tris')
  const rig = drei.gltf.scene.parent!.parent!
  expect(rig.position.x).toBe(0) // move=0

  await act(async () => page.roots.splice(0).forEach((r) => r.unmount()))
  expect(cancelAnimationFrame).toHaveBeenCalled()
  const text = hud.textContent
  frame(2000)
  expect(hud.textContent).toBe(text) // the counter stopped with the page
})
