import * as THREE from "three";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { useFrame, type ThreeElements, type ThreeEvent } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import type { MnemoClip } from "./useMnemoStore";

/** Mnémo 3D (Blender → GLB, Draco). Clips: idle talk think point celebrate sleep wake appear disappear. */
const MODEL_URL = "./mnemo/mnemo.glb";
const DRACO_URL = "./draco/"; // local decoder copied from three/examples (no CDN)
const LOOPS: ReadonlySet<MnemoClip> = new Set(["idle", "talk", "think", "point", "celebrate", "sleep"]);
/** one frame per clip to hold when motion is reduced (fraction of the clip) */
const STILL_AT: Partial<Record<MnemoClip, number>> = { celebrate: 0.25, point: 0, talk: 0.1 };
const MAX_LOOK = THREE.MathUtils.degToRad(38);

export type Mnemo3DProps = Omit<ThreeElements["group"], "ref"> & {
  clip: MnemoClip;
  /** bump to replay the same clip from the start */
  replay?: number;
  /** memoryProgress 0..1: lights the core, the ring arc and the circuit */
  progress: number;
  /** world point the head turns to (null: straight ahead) */
  lookTarget?: THREE.Vector3 | null;
  reducedMotion?: boolean;
  /** dim the glow (asleep) */
  dim?: boolean;
  onClipEnd?: (clip: MnemoClip) => void;
  onActivate?: (e: ThreeEvent<MouseEvent>) => void;
};

function arcTexture() {
  // alpha falls 1 → 0 along u, so alphaTest = 1 - progress keeps the arc u ≤ progress
  const w = 256;
  const data = new Uint8Array(w * 4);
  for (let i = 0; i < w; i++) data.fill(Math.round(255 * (1 - i / (w - 1))), i * 4, i * 4 + 4);
  const t = new THREE.DataTexture(data, w, 1);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

type Glow = { mat: THREE.MeshStandardMaterial; base: number; lo: number };

export const Mnemo3D = forwardRef<THREE.Group, Mnemo3DProps>(function Mnemo3D(
  { clip, replay = 0, progress, lookTarget = null, reducedMotion = false, dim = false, onClipEnd, onActivate, ...group },
  ref,
) {
  const { scene, animations } = useGLTF(MODEL_URL, DRACO_URL);
  const root = useRef<THREE.Group>(null!);
  useImperativeHandle(ref, () => root.current, []);
  const { actions, mixer } = useAnimations(animations, root);

  // ---- materials driven by memoryProgress
  const rig = useMemo(() => {
    const glows: Glow[] = [];
    let ring: THREE.MeshStandardMaterial | null = null;
    let ringMesh: THREE.Object3D | null = null;
    const lo: Record<string, number> = { M_Core: 0.3, M_Ring: 0.55, M_Circuit: 0.25, M_RingTrack: 0.6, M_Eye: 1, M_Filament: 0.6 };
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.name in lo) glows.push({ mat, base: mat.emissiveIntensity, lo: lo[mat.name] ?? 1 });
      if (mat.name === "M_Ring") {
        ring = mat;
        ringMesh = m;
      }
    });
    if (ring) {
      const r = ring as THREE.MeshStandardMaterial;
      r.alphaMap = arcTexture();
      r.alphaTest = 0.5;
      r.needsUpdate = true;
    }
    return { glows, ring: ring as THREE.MeshStandardMaterial | null, ringMesh: ringMesh as THREE.Object3D | null, look: scene.getObjectByName("look") ?? null };
  }, [scene]);
  const restLook = useMemo(() => rig.look?.quaternion.clone() ?? new THREE.Quaternion(), [rig]);

  // ---- clip switching with crossfades
  const current = useRef<THREE.AnimationAction | null>(null);
  useEffect(() => {
    const a = actions[clip];
    if (!a) return;
    const loop = LOOPS.has(clip);
    const prev = current.current;
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    a.play();
    if (reducedMotion) {
      // no movement: hold one representative frame (one-shots jump to their end)
      a.time = loop ? (STILL_AT[clip] ?? 0) * a.getClip().duration : a.getClip().duration;
      a.paused = true;
      if (!loop) queueMicrotask(() => onClipEnd?.(clip));
    }
    if (prev && prev !== a) {
      if (reducedMotion) prev.stop();
      else a.crossFadeFrom(prev, 0.35, false);
    }
    current.current = a;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip, replay, actions, reducedMotion]);

  useEffect(() => {
    const onFinished = (e: { action: THREE.AnimationAction }) => onClipEnd?.(e.action.getClip().name as MnemoClip);
    mixer.addEventListener("finished", onFinished);
    return () => mixer.removeEventListener("finished", onFinished);
  }, [mixer, onClipEnd]);

  // ---- per frame: glow from progress, ring arc, head look-at
  const shown = useRef(progress);
  const tmp = useMemo(
    () => ({ qP: new THREE.Quaternion(), qG: new THREE.Quaternion(), qD: new THREE.Quaternion(), q: new THREE.Quaternion(), p: new THREE.Vector3(), d: new THREE.Vector3(), f: new THREE.Vector3() }),
    [],
  );
  useFrame((_, dt) => {
    const k = reducedMotion ? 1 : 1 - Math.exp(-3 * dt);
    shown.current += (progress - shown.current) * k;
    const p = shown.current;
    const sleepy = dim ? 0.45 : 1;
    for (const g of rig.glows) g.mat.emissiveIntensity = g.base * (g.lo + (1 - g.lo) * p) * sleepy;
    if (rig.ring && rig.ringMesh) {
      rig.ringMesh.visible = p > 0.004;
      rig.ring.alphaTest = THREE.MathUtils.clamp(1 - p, 0.002, 0.998);
    }
    const look = rig.look;
    if (!look?.parent) return;
    let target = restLook;
    if (lookTarget) {
      look.parent.getWorldQuaternion(tmp.qP).invert();
      look.getWorldPosition(tmp.p);
      tmp.d.copy(lookTarget).sub(tmp.p).normalize().applyQuaternion(tmp.qP);
      root.current.getWorldQuaternion(tmp.qG);
      tmp.f.set(0, 0, 1).applyQuaternion(tmp.qG).applyQuaternion(tmp.qP);
      tmp.qD.setFromUnitVectors(tmp.f, tmp.d);
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(tmp.qD.w, -1, 1));
      if (angle > MAX_LOOK) tmp.qD.slerp(new THREE.Quaternion(), 1 - MAX_LOOK / angle);
      target = tmp.q.copy(tmp.qD).multiply(restLook);
    }
    look.quaternion.slerp(target, reducedMotion ? 1 : 1 - Math.exp(-6 * dt));
  });

  return (
    <group ref={root} {...group}>
      <primitive
        object={scene}
        onClick={onActivate}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      />
    </group>
  );
});

useGLTF.preload(MODEL_URL, DRACO_URL);
