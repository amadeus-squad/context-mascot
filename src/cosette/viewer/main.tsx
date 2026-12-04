/**
 * Cosette 3D alone, for checks and videos: /src/cosette/viewer.html?clip=idle&progress=0.6&move=1&step=1&reduced=0
 * step=1: the clock only moves when window.__viewer.step(dt) is called (frame-exact recordings).
 * Otherwise it runs live and shows fps + draw calls.
 */
import * as THREE from "three";
import { StrictMode, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Mnemo3D } from "../Mnemo3D";
import type { MnemoClip } from "../useMnemoStore";

const q = new URLSearchParams(location.search);
const STEP = q.get("step") === "1";
const MOVE = q.get("move") === "1";
const REDUCED = q.get("reduced") === "1";
const PROGRESS = Number(q.get("progress") ?? 0.6);

declare global {
  interface Window { __viewer?: { setClip: (c: MnemoClip) => void; step: (dt: number) => void; stats: () => { calls: number; triangles: number } } }
}

function Rig({ clip }: Readonly<{ clip: MnemoClip }>) {
  const g = useRef<THREE.Group>(null!);
  const look = useRef(new THREE.Vector3(0, 1.1, 3));
  useFrame(({ clock }) => {
    if (!MOVE) return;
    const t = clock.elapsedTime;
    g.current.position.x = Math.sin(t * 1.3) * 0.6; // moving side to side: shows the cape inertia
  });
  return <group ref={g}><Mnemo3D clip={clip} progress={PROGRESS} lookTarget={look.current} reducedMotion={REDUCED} dim={clip === "sleep"} /></group>;
}

function Driver() {
  const { advance, gl } = useThree();
  const t = useRef(0);
  useEffect(() => {
    window.__viewer = {
      ...window.__viewer!,
      // frameloop "never": R3F takes the timestamp as the clock time in seconds (delta = timestamp - elapsedTime)
      step: (dt: number) => { t.current += dt; advance(t.current); },
      stats: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles }),
    };
  }, [advance, gl]);
  useEffect(() => {
    if (STEP) return;
    const hud = document.getElementById("hud")!;
    let frames = 0;
    let last = performance.now();
    let id = 0;
    const tick = () => {
      frames++;
      const now = performance.now();
      if (now - last > 1000) {
        hud.textContent = `${Math.round((frames * 1000) / (now - last))} fps · ${gl.info.render.calls} draw calls · ${gl.info.render.triangles} tris`;
        frames = 0; last = now;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [gl]);
  return null;
}

function App() {
  const [clip, setClip] = useState<MnemoClip>((q.get("clip") as MnemoClip) ?? "idle");
  useEffect(() => { window.__viewer = { ...window.__viewer!, setClip }; }, []);
  return (
    <Canvas frameloop={STEP ? "never" : "always"} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: STEP }}
      camera={{ fov: 30, position: [0, 0.75, 3.2] }} onCreated={({ camera }) => camera.lookAt(0, 0.55, 0)}>
      <color attach="background" args={["#dfe6f2"]} />
      <directionalLight position={[2, 6, 4]} intensity={2} />
      <hemisphereLight intensity={1.2} groundColor="#d9e7ff" color="#fff" />
      <Suspense fallback={null}><Rig clip={clip} /></Suspense>
      <Driver />
    </Canvas>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
