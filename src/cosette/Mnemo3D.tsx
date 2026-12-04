import * as THREE from "three";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeElements, type ThreeEvent } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import type { MnemoClip } from "./useMnemoStore";
import { bodyMaterial, makeHalos, makeUniforms, outlineMaterial, updateGlow } from "./mnemoLook";

/**
 * Mnémo 3D (Blender → GLB, Draco, one skinned mesh). Clips: idle talk think point celebrate sleep wake appear disappear.
 * On top of every clip, layered after the mixer each frame: breathing, a soft float, head micro-moves, random blinks,
 * a heart beat that quickens with memoryProgress, the cape rippling and lagging behind moves (vertex shader),
 * light running in the circuit. Toon shading + thin outline + eye/heart halos: 3 draw calls.
 * Reduced motion: clips hold one frame, only a slow breathing stays. Off screen: the extra layers stop.
 */
const MODEL_URL = `${import.meta.env.BASE_URL}mnemo/mnemo.glb`;
const DRACO_URL = `${import.meta.env.BASE_URL}draco/`; // three.js's own decoder, served by scripts/draco-decoder.js (no CDN)
const LOOPS: ReadonlySet<MnemoClip> = new Set(["idle", "talk", "think", "point", "celebrate", "sleep"]);
/** one frame per clip to hold when motion is reduced (fraction of the clip) */
const STILL_AT: Partial<Record<MnemoClip, number>> = { celebrate: 0.25, point: 0, talk: 0.1 };
const MAX_LOOK = THREE.MathUtils.degToRad(38);
const STRAIGHT = new THREE.Quaternion();
const OUTLINE_PX = 1.6;
const HALO = [
  { bone: "eye_L", size: 0.2, alpha: 0.75, fwd: 0.04 },
  { bone: "eye_R", size: 0.2, alpha: 0.75, fwd: 0.04 },
  { bone: "core", size: 0.2, alpha: 0.5, fwd: 0.03 },
] as const;

export type Mnemo3DProps = Readonly<Omit<ThreeElements["group"], "ref"> & {
  clip: MnemoClip;
  /** bump to replay the same clip from the start */
  replay?: number;
  /** memoryProgress 0..1: lights the core, the ring arc and the circuit, quickens the heart */
  progress: number;
  /** world point the head turns to (null: straight ahead) */
  lookTarget?: THREE.Vector3 | null;
  reducedMotion?: boolean;
  /** dim the glow (asleep) */
  dim?: boolean;
  onClipEnd?: (clip: MnemoClip) => void;
  onActivate?: (e: ThreeEvent<MouseEvent>) => void;
}>;

/** two quick beats then a rest, 0..1 */
function heartbeat(x: number) {
  const f = x - Math.floor(x);
  return Math.exp(-(((f - 0.08) / 0.045) ** 2)) + 0.6 * Math.exp(-(((f - 0.26) / 0.05) ** 2));
}
/** smooth value noise, -1..1 */
function noise(t: number, seed: number) {
  return Math.sin(t * 1.3 + seed) * 0.5 + Math.sin(t * 2.9 + seed * 2.1) * 0.3 + Math.sin(t * 5.3 + seed * 0.7) * 0.2;
}

export const Mnemo3D = forwardRef<THREE.Group, Mnemo3DProps>(function Mnemo3D(
  { clip, replay = 0, progress, lookTarget = null, reducedMotion = false, dim = false, onClipEnd, onActivate, ...group },
  ref,
) {
  const { scene, animations } = useGLTF(MODEL_URL, DRACO_URL);
  const root = useRef<THREE.Group>(null!);
  useImperativeHandle(ref, () => root.current, []);
  const { actions, mixer } = useAnimations(animations, root);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);

  // ---- one-time setup on the (cached) GLB scene: toon body, outline twin, halos
  const rig = useMemo(() => {
    let body: THREE.SkinnedMesh | null = null;
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name !== "MnemoOutline") body = o as THREE.SkinnedMesh;
    });
    if (!body) throw new Error("mnemo.glb: no skinned body");
    const b = body as THREE.SkinnedMesh;
    let u = b.userData.look as ReturnType<typeof makeUniforms> | undefined;
    if (!u) {
      u = makeUniforms();
      b.userData.look = u;
      const geo = b.geometry;
      geo.setAttribute("kindAttr", geo.getAttribute("uv"));
      b.material = bodyMaterial(u);
      b.castShadow = true;
      b.computeBoundingSphere();
      b.boundingSphere!.radius *= 1.6; // clips + cape move a little outside the bind pose
      const outline = new THREE.SkinnedMesh(geo, outlineMaterial(u));
      outline.name = "MnemoOutline";
      outline.bind(b.skeleton, b.bindMatrix);
      outline.boundingSphere = b.boundingSphere;
      outline.raycast = () => {};
      b.parent!.add(outline);
      scene.add(makeHalos(HALO.length));
    }
    const bone = (n: string) => scene.getObjectByName(n) ?? null;
    return {
      u,
      body: b,
      halos: scene.getObjectByName("MnemoHalos") as THREE.Points,
      look: bone("look"),
      head: bone("head"),
      bodyBone: bone("body"),
      float: bone("float"),
      core: bone("core"),
      eyes: [bone("eye_L"), bone("eye_R")],
      haloBones: HALO.map((h) => bone(h.bone)),
    };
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

  // ---- per frame, after the mixer (this hook is registered after useAnimations' one)
  const st = useRef({
    shown: progress, t: 0, beatPhase: 0, nextBlink: 2 + Math.random() * 3, blinkAt: -1,
    prevPos: new THREE.Vector3(), hasPrev: false, sway: new THREE.Vector3(), swayVel: new THREE.Vector3(),
    // smooth on/off for every layer (soft transitions when motion is reduced / restored)
    live: reducedMotion ? 0 : 1,
  });
  const tmp = useMemo(
    () => ({
      qP: new THREE.Quaternion(), qG: new THREE.Quaternion(), qD: new THREE.Quaternion(), q: new THREE.Quaternion(),
      e: new THREE.Euler(), v2: new THREE.Vector2(), p: new THREE.Vector3(), d: new THREE.Vector3(), f: new THREE.Vector3(), v: new THREE.Vector3(),
      s: new THREE.Vector3(), sphere: new THREE.Sphere(), frustum: new THREE.Frustum(), m: new THREE.Matrix4(),
    }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = st.current;
    const u = rig.u;
    const g = root.current;
    if (!g) return;

    // off screen: skip the extra layers (the tab being hidden already stops the frame loop)
    tmp.sphere.copy(rig.body.boundingSphere!).applyMatrix4(rig.body.matrixWorld);
    tmp.frustum.setFromProjectionMatrix(tmp.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const onScreen = tmp.frustum.intersectsSphere(tmp.sphere);
    mixer.timeScale = onScreen ? 1 : 0;
    if (!onScreen) return;

    s.t += dt;
    const t = s.t;
    s.live += ((reducedMotion ? 0 : 1) - s.live) * (1 - Math.exp(-4 * dt));
    const live = s.live;
    s.shown += (progress - s.shown) * (reducedMotion ? 1 : 1 - Math.exp(-3 * dt));
    const p = s.shown;

    // heart: quicker and stronger as memories come back
    s.beatPhase += dt * (0.8 + 0.7 * p) * (dim ? 0.6 : 1);
    const beat = heartbeat(s.beatPhase) * live;
    updateGlow(u, p, beat, dim);
    u.uTime.value = t;
    u.uWave.value = live;
    u.uFlow.value = live;
    // outline ≈ OUTLINE_PX on screen whatever the distance / fov
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
    u.uOutline.value = (OUTLINE_PX * 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)) / Math.max(size.height, 1);

    // cape lag: a spring pulled opposite to the body's motion, in model space
    g.getWorldPosition(tmp.p);
    g.getWorldScale(tmp.s);
    if (s.hasPrev && dt > 0) {
      tmp.v.copy(tmp.p).sub(s.prevPos).divideScalar(dt * Math.max(tmp.s.x, 1e-3)); // model units / s
      g.getWorldQuaternion(tmp.qG).invert();
      tmp.v.applyQuaternion(tmp.qG).multiplyScalar(-0.06).clampLength(0, 0.06);
      tmp.v.y *= 0.4;
      // critically damped spring towards that lag
      s.swayVel.addScaledVector(tmp.v.sub(s.sway), 60 * dt).multiplyScalar(Math.exp(-11 * dt));
      s.sway.addScaledVector(s.swayVel, dt);
    }
    s.prevPos.copy(tmp.p);
    s.hasPrev = true;
    u.uSway.value.copy(s.sway).multiplyScalar(live);

    // breathing (always, slower when motion is reduced), float, head micro-moves, blinks, heart scale
    const breath = Math.sin(t * ((2 * Math.PI) / (reducedMotion ? 5.5 : 3.6)));
    rig.bodyBone?.scale.multiply(tmp.v.set(1 + 0.01 * breath, 1 - 0.005 * breath, 1 + 0.01 * breath));
    if (rig.float) rig.float.position.y += 0.007 * Math.sin(t * 1.25) * live;
    if (rig.head) {
      tmp.e.set(0.022 * noise(t * 0.7, 1.3) * live, 0.03 * noise(t * 0.5, 4.1) * live, 0.015 * noise(t * 0.6, 7.7) * live);
      rig.head.quaternion.multiply(tmp.q.setFromEuler(tmp.e));
    }
    if (rig.core) rig.core.scale.multiplyScalar(1 + (0.05 + 0.05 * p) * beat);
    if (!reducedMotion && clip !== "sleep") {
      if (t > s.nextBlink) {
        s.blinkAt = t;
        s.nextBlink = t + 2.4 + Math.random() * 3.6 + (Math.random() < 0.2 ? -2 : 0); // sometimes a double blink
      }
      const k = s.blinkAt < 0 ? 0 : Math.max(0, 1 - Math.abs(t - s.blinkAt - 0.07) / 0.07);
      for (const e of rig.eyes) if (e) e.scale.y *= 1 - 0.92 * k;
    }

    // halos follow their bones; eyes fade when the clip hides them (celebrate / sleep)
    const pos = rig.halos.geometry.getAttribute("position") as THREE.BufferAttribute;
    const sz = rig.halos.geometry.getAttribute("size") as THREE.BufferAttribute;
    const al = rig.halos.geometry.getAttribute("alpha") as THREE.BufferAttribute;
    scene.updateMatrixWorld();
    rig.halos.parent!.updateWorldMatrix(true, false);
    tmp.m.copy(rig.halos.parent!.matrixWorld).invert();
    HALO.forEach((h, i) => {
      const b = rig.haloBones[i];
      if (!b) return;
      b.getWorldPosition(tmp.d);
      g.getWorldQuaternion(tmp.qG);
      tmp.d.add(tmp.f.set(0, 0, h.fwd * tmp.s.x).applyQuaternion(tmp.qG)).applyMatrix4(tmp.m);
      pos.setXYZ(i, tmp.d.x, tmp.d.y, tmp.d.z);
      const open = h.bone === "core" ? 1 : THREE.MathUtils.clamp(b.scale.y * b.scale.x, 0, 1);
      const glow = h.bone === "core" ? 0.55 + 0.45 * p + 0.5 * beat : 1;
      sz.setX(i, h.size * glow);
      al.setX(i, h.alpha * open * (dim ? 0.4 : 1) * (h.bone === "core" ? 0.5 + 0.5 * p : 1));
    });
    pos.needsUpdate = true;
    sz.needsUpdate = true;
    al.needsUpdate = true;
    const mat = rig.halos.material as THREE.ShaderMaterial;
    mat.uniforms.uScale!.value = (gl.getDrawingBufferSize(tmp.v2).y / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2))) * tmp.s.x;

    // head look-at (on the `look` bone, which no clip animates)
    const look = rig.look;
    if (!look?.parent) return;
    let target = restLook;
    if (lookTarget) {
      look.parent.getWorldQuaternion(tmp.qP).invert();
      look.getWorldPosition(tmp.p);
      tmp.d.copy(lookTarget).sub(tmp.p).normalize().applyQuaternion(tmp.qP);
      g.getWorldQuaternion(tmp.qG);
      tmp.f.set(0, 0, 1).applyQuaternion(tmp.qG).applyQuaternion(tmp.qP);
      tmp.qD.setFromUnitVectors(tmp.f, tmp.d);
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(tmp.qD.w, -1, 1));
      if (angle > MAX_LOOK) tmp.qD.slerp(STRAIGHT, 1 - MAX_LOOK / angle);
      target = tmp.q.copy(tmp.qD).multiply(restLook);
    }
    look.quaternion.slerp(target, reducedMotion ? 1 : 1 - Math.exp(-6 * dt));
  });

  // pointer cursor while hovered; never left behind if she goes away under the pointer
  const hovered = useRef(false);
  const hover = (on: boolean) => {
    hovered.current = on;
    document.body.style.cursor = on ? "pointer" : "";
  };
  useEffect(() => () => {
    if (hovered.current) document.body.style.cursor = "";
  }, []);

  return (
    <group ref={root} {...group}>
      <primitive
        object={scene}
        onClick={onActivate}
        onPointerOver={() => hover(true)}
        onPointerOut={() => hover(false)}
      />
    </group>
  );
});

useGLTF.preload(MODEL_URL, DRACO_URL);
