import * as THREE from "three";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, Sparkles } from "@react-three/drei";
import { Mnemo3D } from "./Mnemo3D";
import { playerBus } from "./playerBus";
import { LINES } from "./lines";
import { FIND_MODE, MEMORY_SPOTS, SLEEP_SPOT, progressOf, useMnemoStore, type MnemoClip } from "./useMnemoStore";
import { useFlight } from "./useFlight";
import type { CameraControls as CameraControlsImpl } from "@react-three/drei";
import { useReducedMotion } from "./useReducedMotion";
import { speaking } from "./voice";
import { placeAt } from "./places";

const SCALE = { first: 0.5, third: 0.8 } as const;   // ≈ 0.6 m in front of the eyes / ≈ 1 m beside the head
/** model units: height of Mnémo's body centre above his feet (pivot of the flips) */
const CENTRE = 0.5;
const WAKE_RADIUS = 3.2;
const PICK_RADIUS = 1.9;
const TELEPORT_DIST = 18;
const NAP_AFTER = 30;          // s without moving → Mnémo naps
const HINT_AFTER = 8;          // s without moving → Mnémo shows the way (spontaneous)
const HINT_EVERY = 25;
const PLACE_GAP = 1.2;         // s of silence before reacting to a new place
const BUBBLE_AFTER_VOICE = 1.2; // s the bubble stays once the voice has finished
const CHATTER_AFTER = 14;      // s of silence while moving → a bit of small talk
/** quick reactions: what triggers them and how often they may come back (s) */
const BARK_GAP = { jump: 5, land: 4, fast: 14 } as const;
const JUMP_VUP = 3.2;          // m/s upwards from the ground
const FALL_VUP = -9;           // m/s downwards: a real fall, "ouf !" on landing
const FAST = { walk: 9, vehicle: 16 } as const;
const NEAR_MEMORY = 7;         // m: "un souvenir est tout près !"
const _v = new THREE.Vector3();

function talkSeconds(text: string) {
  return THREE.MathUtils.clamp(text.length * 0.055, 1.6, 5);
}

/** how fast she catches up with her spot (1/s): quicker from far away, and in first person */
function followRate(gap: number, firstPerson: boolean) {
  if (gap > 4) return 7;
  return firstPerson ? 5 : 3.5;
}

/** the looping clip that fits what she is doing (one-shots are chosen elsewhere) */
function pickClip(o: { celebrating: boolean; pointing: boolean; talking: boolean; napping: boolean; inVehicle: boolean }): MnemoClip {
  if (o.celebrating) return "celebrate";
  if (o.pointing) return "point";
  if (o.talking) return "talk";
  if (o.napping) return "sleep";
  return o.inVehicle ? "think" : "idle";
}

/** A faded memory (grey) that Mnémo can relight once found (cyan). */
function MemoryOrb({ pos, lit, reduced }: Readonly<{ pos: readonly [number, number, number]; lit: boolean; reduced: boolean }>) {
  const ref = useRef<THREE.Group>(null!);
  const seed = useMemo(() => Math.random() * 10, []);
  useFrame(({ clock }) => {
    if (reduced) return;
    const t = clock.elapsedTime + seed;
    ref.current.position.y = pos[1] + Math.sin(t * 1.6) * 0.12;
    ref.current.rotation.y = t * 0.8;
  });
  return (
    <group ref={ref} position={pos as unknown as THREE.Vector3Tuple}>
      <mesh castShadow>
        <icosahedronGeometry args={[0.22, 1]} />
        <meshStandardMaterial color={lit ? "#bff6ff" : "#9aa3b5"} emissive={lit ? "#46e6ff" : "#30384a"} emissiveIntensity={lit ? 2.4 : 0.4} roughness={0.3} flatShading />
      </mesh>
      <mesh rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[0.36, 0.018, 6, 40]} />
        <meshStandardMaterial color={lit ? "#7fe7ff" : "#8a93a6"} emissive={lit ? "#46e6ff" : "#000000"} emissiveIntensity={lit ? 1.6 : 0} />
      </mesh>
      {lit && !reduced && <Sparkles count={10} scale={1.2} size={2.5} speed={0.4} color="#7fe7ff" />}
    </group>
  );
}

function SpeechBubble({ y }: Readonly<{ y: number }>) {
  const bubble = useMnemoStore((s) => s.bubble);
  const dismiss = useMnemoStore((s) => s.dismiss);
  if (!bubble) return null;
  return (
    <Html position={[0, y, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "auto" }}>
      {/* the HUD carries the aria-live copy; this one is visual + its button */}
      <div className="mnemoBubble" lang="fr" aria-hidden="false">
        <p className="mnemoBubbleText">{bubble.text}</p>
        <button type="button" className="mnemoBubbleOk" onClick={dismiss}>OK</button>
      </div>
    </Html>
  );
}

export function MnemoCompanion() {
  const group = useRef<THREE.Group>(null!);
  const flight = useRef<THREE.Group>(null!);
  const { camera, scene } = useThree();
  const controls = useThree((st) => st.controls) as unknown as CameraControlsImpl | null;
  const view = useMnemoStore((st) => st.view);
  const scale = SCALE[view];
  const reduced = useReducedMotion();
  const phase = useMnemoStore((s) => s.phase);
  const collected = useMnemoStore((s) => s.collected);
  const progress = progressOf(collected);
  const [clip, setClipState] = useState<MnemoClip>(FIND_MODE ? "sleep" : "appear");
  const [replay, setReplay] = useState(0);
  const [lookAt, setLookAt] = useState<THREE.Vector3 | null>(null);

  const s = useRef({
    clip: (FIND_MODE ? "sleep" : "appear") as MnemoClip,
    oneShot: (FIND_MODE ? null : "appear") as MnemoClip | null,   // wake / appear / disappear running
    celebrateUntil: 0,
    pointUntil: 0,
    pointDir: new THREE.Vector3(),
    talkUntil: 0,
    bubbleId: 0,
    bubbleHideAt: 0,
    napping: false,
    teleporting: false,
    lastHint: -999,
    fadedSaid: -999,
    controller: "walk",
    target: new THREE.Vector3(),
    look: new THREE.Vector3(),
    basis: new THREE.Matrix4(),
    q: new THREE.Quaternion(),
    right: new THREE.Vector3(),
    fwd: new THREE.Vector3(),
    placed: false,
    greeted: false,
    camDir: new THREE.Vector3(),
    /** places already commented (once each) and memories already announced as "tout près" */
    visited: new Set<string>(),
    nearSaid: new Set<number>(),
    quietSince: 0,
    barkAt: { jump: -99, land: -99, fast: -99 } as Record<keyof typeof BARK_GAP, number>,
    airborne: false,
    fallMin: 0,
    fastFor: 0,
    wasSpeaking: false,
    /** delayed lines (the « how to » tip): cleared if she leaves the scene first */
    timers: [] as ReturnType<typeof setTimeout>[],
  });
  const tricks = useFlight(flight, CENTRE * scale, reduced);

  const setClip = useCallback((c: MnemoClip) => {
    if (s.current.clip === c) return;
    s.current.clip = c;
    setClipState(c);
  }, []);

  const play = useCallback((c: MnemoClip) => {
    s.current.oneShot = c;
    s.current.clip = c;
    setClipState(c);
    setReplay((n) => n + 1); // restarts even if it is the same clip as before
  }, []);

  const sayLater = useCallback((ms: number) => {
    s.current.timers.push(setTimeout(() => useMnemoStore.getState().say(LINES.howto), ms));
  }, []);
  useEffect(() => {
    const cur = s.current;
    return () => {
      cur.timers.forEach(clearTimeout);
      cur.timers = [];
    };
  }, []);

  // dev only: a handle for the Playwright checks
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __mnemo?: unknown };
    w.__mnemo = { bus: playerBus, store: useMnemoStore, clip: () => s.current.clip, pos: () => group.current?.position.toArray(),
      flip: () => { const r = flight.current?.rotation; return r ? Math.max(Math.abs(r.x), Math.abs(r.y), Math.abs(r.z)) : 0; },
      cam: () => { const d = new THREE.Vector3(); camera.getWorldDirection(d); return { p: camera.position.toArray(), d: d.toArray() }; },
      heroVisible: () => scene.getObjectByName("Mannequin")?.visible ?? null };
    return () => { delete w.__mnemo; };
  }, [camera, scene]);

  // first person by default (V switches); drei's CameraControls is the default controls
  useEffect(() => {
    if (!controls) return;
    if (view === "first") {
      controls.minDistance = 0.02;
      controls.maxDistance = 0.02;
      void controls.dollyTo(0.02, false);
    } else {
      controls.minDistance = 1.5;
      controls.maxDistance = 12;
      void controls.dollyTo(4.5, true);
    }
  }, [controls, view]);

  // nearest lit-but-not-collected memory
  const nearest = useCallback(() => {
    const { collected: col } = useMnemoStore.getState();
    let best = -1;
    let bestD = Infinity;
    MEMORY_SPOTS.forEach((p, i) => {
      if (col[i]) return;
      const d = _v.set(...p).distanceTo(playerBus.pos);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best < 0 ? null : { i: best, d: bestD };
  }, []);

  const showTheWay = useCallback((spontaneous: boolean, now: number) => {
    const st = useMnemoStore.getState();
    const n = nearest();
    if (!n) { st.say(progressOf(st.collected) >= 1 ? LINES.done : LINES.who, spontaneous); return; }
    const left = st.collected.filter((c) => !c).length;
    st.say(LINES.nearest(left, Math.round(n.d)), spontaneous);
    if (spontaneous && st.quiet) return;
    const spot = MEMORY_SPOTS[n.i]!;
    s.current.pointDir.set(...spot).sub(group.current.position);
    s.current.pointUntil = now + 3.2;
  }, [nearest]);

  // player asks (E key / HUD button / click on Mnémo)
  const talkRequests = useMnemoStore((st) => st.talkRequests);
  const clock = useThree((st) => st.clock);
  useEffect(() => {
    if (talkRequests === 0) return;
    const st = useMnemoStore.getState();
    if (st.phase === "hidden") { st.say(LINES.hint, false); return; }
    s.current.napping = false;
    showTheWay(false, clock.elapsedTime);
  }, [talkRequests, showTheWay, clock]);

  const onClipEnd = useCallback((c: MnemoClip) => {
    const cur = s.current;
    if (c !== cur.oneShot) return;
    cur.oneShot = null;
    if (c === "disappear") {
      group.current.position.copy(cur.target);
      cur.teleporting = false;
      play("appear");
      useMnemoStore.getState().say(LINES.back);
    }
  }, [play]);

  useFrame(({ clock: ck }, dt) => {
    if (!playerBus.ready || !group.current) return;
    const now = ck.elapsedTime;
    const cur = s.current;
    const st = useMnemoStore.getState();
    const g = group.current;
    const up = playerBus.up;

    // ---------------- asleep in his hiding place, waiting to be found
    if (st.phase === "hidden") {
      if (!cur.placed) {
        g.position.set(...SLEEP_SPOT);
        g.rotation.set(0, Math.PI, 0);
        cur.placed = true;
      }
      const d = g.position.distanceTo(playerBus.pos);
      st.setWarmth(THREE.MathUtils.clamp(1 - (d - WAKE_RADIUS) / 30, 0, 1));
      // touching a faded memory before finding him
      MEMORY_SPOTS.forEach((p) => {
        if (_v.set(...p).distanceTo(playerBus.pos) < PICK_RADIUS && now - cur.fadedSaid > 8) {
          cur.fadedSaid = now;
          st.say(LINES.faded, false);
        }
      });
      if (d < WAKE_RADIUS && playerBus.controller === "walk") {
        st.setPhase("following");
        st.setWarmth(1);
        play("wake");
        st.say(LINES.wake, false);
        cur.talkUntil = now + talkSeconds(LINES.wake.text);
        cur.lastHint = now + 6; // first tip comes a little later
        sayLater(9000);
      }
      if (lookAt) setLookAt(null);
      return;
    }

    if (!cur.greeted && !FIND_MODE) {
      cur.greeted = true;
      st.say(LINES.hello, false);
      cur.lastHint = now + 10;
      sayLater(11000);
    }

    // ---------------- following the hero
    const firstPerson = st.view === "first";
    const inVehicle = playerBus.controller !== "walk";
    if (playerBus.controller !== cur.controller) {
      if (inVehicle) st.say(LINES.vehicle);
      cur.controller = playerBus.controller;
    }
    cur.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    cur.right.addScaledVector(up, -cur.right.dot(up)).normalize();
    if (firstPerson) {
      // in front of the eyes, on the right: follows where the player looks (half of the pitch)
      camera.getWorldDirection(cur.camDir);
      cur.fwd.copy(cur.camDir).addScaledVector(up, -cur.camDir.dot(up)).normalize().lerp(cur.camDir, 0.5).normalize();
      cur.target.copy(camera.position)
        .addScaledVector(cur.fwd, inVehicle ? 3.4 : 2.3)
        .addScaledVector(cur.right, inVehicle ? 1.3 : 0.85)
        .addScaledVector(up, -CENTRE * scale - (inVehicle ? 0.1 : 0.2));
    } else {
      cur.target.copy(playerBus.pos)
        .addScaledVector(cur.right, inVehicle ? 2.4 : 1.05)
        .addScaledVector(up, inVehicle ? 1.1 : 0.05);
    }

    if (!cur.placed) {           // first frame: start right where he belongs (no "teleport")
      g.position.copy(cur.target);
      cur.placed = true;
    }
    // first person: the camera sits inside the hero, so his own body is hidden (third person: shown)
    const hero = scene.getObjectByName("Mannequin");
    if (hero) hero.visible = !firstPerson;

    const gap = g.position.distanceTo(cur.target);
    if (gap > TELEPORT_DIST && !cur.teleporting && !reduced && !firstPerson) {
      cur.teleporting = true;
      play("disappear");
    } else if (!cur.teleporting) {
      const k = reduced ? 1 : 1 - Math.exp(-followRate(gap, firstPerson) * dt);
      g.position.lerp(cur.target, k);
    }

    // orientation: face the camera, or turn the pointing arm (+X) towards a memory
    const pointing = now < cur.pointUntil;
    if (pointing) {
      const x = cur.pointDir.clone().addScaledVector(up, -cur.pointDir.dot(up)).normalize();
      cur.fwd.crossVectors(x, up).normalize();
      cur.basis.makeBasis(x, up, cur.fwd);
    } else {
      cur.fwd.copy(camera.position).sub(g.position);
      cur.fwd.addScaledVector(up, -cur.fwd.dot(up)).normalize();
      const x = new THREE.Vector3().crossVectors(up, cur.fwd).normalize();
      cur.basis.makeBasis(x, up, cur.fwd);
    }
    cur.q.setFromRotationMatrix(cur.basis);
    g.quaternion.slerp(cur.q, reduced ? 1 : 1 - Math.exp(-5 * dt));

    // memories: walking through one relights it
    st.collected.forEach((c, i) => {
      if (c) return;
      if (_v.set(...MEMORY_SPOTS[i]!).distanceTo(playerBus.pos) < PICK_RADIUS) {
        st.collect(i);
        const after = useMnemoStore.getState().collected;
        const n = after.filter(Boolean).length;
        const line = n === after.length ? LINES.all : LINES.got(n, after.length);
        st.say(line, false);
        cur.talkUntil = now + talkSeconds(line.text);
        cur.celebrateUntil = now + (n === after.length ? 4 : 2.2);
        tricks.trigger("flip");
        cur.napping = false;
      }
    });

    // bubble bookkeeping: talking while it is fresh, auto-hide later
    const b = useMnemoStore.getState().bubble;
    if (b && b.id !== cur.bubbleId) {
      cur.bubbleId = b.id;
      // a voiced line: the talk clip follows the audio (below); text only: a reading-time estimate
      const voiced = !!b.voice && !st.quiet;
      cur.talkUntil = voiced ? 0 : Math.max(cur.talkUntil, now + talkSeconds(b.text));
      cur.bubbleHideAt = now + talkSeconds(b.text) + (voiced ? 3.5 : 1.5); // voiced: shortened when the voice ends
    }
    const voiceOn = speaking();
    if (voiceOn) {
      cur.talkUntil = now + 0.1; // talks exactly while the voice plays
      cur.bubbleHideAt = Math.max(cur.bubbleHideAt, now + 3); // never hides mid-sentence
    } else if (cur.wasSpeaking) {
      cur.bubbleHideAt = Math.min(cur.bubbleHideAt, now + BUBBLE_AFTER_VOICE); // the voice is done: move on
    }
    cur.wasSpeaking = voiceOn;
    if (b && now > cur.bubbleHideAt) st.dismiss();

    // quick reactions to what the hero does: jump, big landing, speed (never over a sentence being spoken)
    const bark = (k: keyof typeof BARK_GAP) => {
      if (voiceOn || cur.oneShot || cur.napping || now - cur.barkAt[k] < BARK_GAP[k] || st.phase !== "following") return;
      cur.barkAt[k] = now;
      st.say(LINES.bark(k));
    };
    if (!inVehicle) {
      if (!cur.airborne && playerBus.vUp > JUMP_VUP) { cur.airborne = true; cur.fallMin = 0; bark("jump"); }
      if (playerBus.vUp < -1) cur.airborne = true;
      cur.fallMin = Math.min(cur.fallMin, playerBus.vUp);
      if (cur.airborne && Math.abs(playerBus.vUp) < 0.5) {
        if (cur.fallMin < FALL_VUP) bark("land");
        cur.airborne = false;
        cur.fallMin = 0;
      }
    }
    cur.fastFor = playerBus.speed > FAST[inVehicle ? "vehicle" : "walk"] ? cur.fastFor + dt : 0;
    if (cur.fastFor > 1) bark("fast");

    // reactions: a new place of the map, a memory nearby (spontaneous: silenced by « Muette »)
    if (b || voiceOn || cur.oneShot || cur.napping) cur.quietSince = now;
    else if (now - cur.quietSince > CHATTER_AFTER && playerBus.stillFor < 1 && st.phase === "following") {
      st.say(LINES.bark("chatter")); // moving along in silence for a while: a bit of small talk
    } else if (now - cur.quietSince > PLACE_GAP && st.phase === "following") {
      const n = nearest();
      const place = placeAt(playerBus.pos.x, playerBus.pos.z, cur.visited);
      if (n && n.d < NEAR_MEMORY && !cur.nearSaid.has(n.i)) {
        cur.nearSaid.add(n.i);
        st.say(LINES.place("nearMemory"));
      } else if (place) {
        cur.visited.add(place);
        st.say(LINES.place(place));
      }
    }

    // naps when the hero stays still for long, helps after a while
    if (playerBus.stillFor > NAP_AFTER && !cur.napping && !b) {
      cur.napping = true;
      st.say(LINES.nap);
    }
    if (cur.napping && playerBus.stillFor < 0.2) {
      cur.napping = false;
      play("wake");
    }
    if (!cur.napping && playerBus.stillFor > HINT_AFTER && now - cur.lastHint > HINT_EVERY && !b && progressOf(st.collected) < 1) {
      cur.lastHint = now;
      showTheWay(true, now);
    }

    // acrobatics while flying (never during a speech, a gesture or reduced motion)
    tricks.update(now, dt, g, { busy: !!b || pointing || !!cur.oneShot || cur.napping });

    // clip choice (one-shots finish first)
    if (!cur.oneShot) {
      setClip(pickClip({
        celebrating: now < cur.celebrateUntil,
        pointing,
        talking: now < cur.talkUntil,
        napping: cur.napping,
        inVehicle,
      }));
    }

    // head: towards the camera while speaking, else towards the hero
    if (b || now < cur.talkUntil || firstPerson) cur.look.copy(camera.position);
    else cur.look.copy(playerBus.pos).addScaledVector(up, 0.35);
    if (lookAt !== cur.look) setLookAt(cur.look); // same vector, mutated each frame
  });

  return (
    <>
      {MEMORY_SPOTS.map((p, i) =>
        collected[i] ? null : <MemoryOrb key={p.join(",")} pos={p} lit={phase === "following"} reduced={reduced} />,
      )}
      <group ref={group}>
        <group ref={flight} position={[0, CENTRE * scale, 0]}>
        <Suspense fallback={null}>
          <Mnemo3D
            position={[0, -CENTRE * scale, 0]}
            scale={scale}
            clip={clip}
            replay={replay}
            progress={progress}
            lookTarget={lookAt}
            reducedMotion={reduced}
            dim={clip === "sleep"}
            onClipEnd={onClipEnd}
            onActivate={(e) => { e.stopPropagation(); useMnemoStore.getState().requestTalk(); }}
          />
        </Suspense>
        </group>
        {phase === "hidden" && (
          <>
            <Sparkles count={28} scale={[1.6, 1.4, 1.6]} position={[0, 0.5, 0]} size={3} speed={reduced ? 0 : 0.35} color="#7fe7ff" />
            <pointLight position={[0, 0.8, 0.6]} intensity={2.5} distance={4} color="#7fe7ff" />
          </>
        )}
        {/* soft key light on his face: the map is lit from above, the mask would read dark */}
        <pointLight position={[0, 0.9, 1.1]} intensity={phase === "hidden" ? 0 : 1.6} distance={3} decay={2} color="#eaf6ff" />
        {/* bubble bottom just above his head (model ≈ 1.2 units tall) */}
        <SpeechBubble y={1.25 * scale + 0.12} />
      </group>
    </>
  );
}
