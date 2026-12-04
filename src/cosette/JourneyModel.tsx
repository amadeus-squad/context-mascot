import { Canvas } from '@react-three/fiber'
import { Suspense, useEffect, useState } from 'react'
import { Mnemo3D } from './Mnemo3D'
import type { MnemoClip } from './useMnemoStore'
import { useReducedMotion } from './useReducedMotion'

const loopDuration: Partial<Record<MnemoClip, number>> = {
  talk: 2400,
  think: 2200,
  point: 2200,
  celebrate: 2600,
  sleep: 2600,
}

function AnimatedCosette({ clips, progress, reducedMotion }: Readonly<{
  clips: readonly MnemoClip[]
  progress: number
  reducedMotion: boolean
}>) {
  const [index, setIndex] = useState(0)
  const clip = clips[index] ?? 'idle'

  useEffect(() => {
    const duration = loopDuration[clip]
    if (duration === undefined) return
    const timer = window.setTimeout(() => setIndex(index + 1), duration)
    return () => window.clearTimeout(timer)
  }, [clip, index])

  return (
    <Mnemo3D
      clip={clip}
      progress={progress}
      reducedMotion={reducedMotion}
      dim={clip === 'sleep'}
      onClipEnd={(finished) => {
        if (finished === clip && clip !== 'disappear') setIndex(index + 1)
      }}
    />
  )
}

export default function JourneyModel({ clips, progress }: Readonly<{
  clips: readonly MnemoClip[]
  progress: number
}>) {
  const reducedMotion = useReducedMotion()

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ fov: 30, position: [0, 0.75, 3.2] }}
      onCreated={({ camera }) => camera.lookAt(0, 0.55, 0)}
      gl={{ alpha: true, antialias: true }}
    >
      <directionalLight position={[2, 6, 4]} intensity={2} />
      <hemisphereLight intensity={1.2} groundColor="#d9e7ff" color="#fff" />
      <Suspense fallback={null}>
        <AnimatedCosette clips={clips} progress={progress} reducedMotion={reducedMotion} />
      </Suspense>
    </Canvas>
  )
}
