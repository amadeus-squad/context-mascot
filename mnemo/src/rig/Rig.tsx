/**
 * Mnémo's body.
 *  - "rig"    (full mode): 11 registered layers animated with Motion for idle/talk;
 *             the drawn state images (crossfaded) for think/point/happy/sleep.
 *  - "images" (light mode): the six state images only. No blend modes, no particles.
 *  - "static" (reduced motion): state images, no float/sway, instant swaps.
 */
import { animate, AnimatePresence, m as motion, useMotionValue, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CANVAS, FX, LAYERS, RIG, STATE_IMG, srcSet, url, type Box } from '../assets';
import type { Pose } from '../types';
import { useBlink, useLookAt } from './hooks';
import { Mouth, ProgressRing, ThinkOrbit } from './Parts';
import * as P from './presets';

export type RenderKind = 'rig' | 'images' | 'static';

export interface RigProps {
  pose: Pose;
  /** restored ratio 0..1 */
  progress: number;
  render: RenderKind;
  /** on-screen width in CSS px */
  size: number;
  /** viseme index, 'loop' (voice off: 5.5 fps loop) or null (mouth hidden) */
  mouth: number | 'loop' | null;
  /** -1..1: lean toward a pointed target */
  lean: number;
  /** increments on each "memory restored" moment: hops + dust burst */
  burst: number;
}

/** ring drawing radius in canvas px (the painted ring) and its SVG box */
const RING_R = 20.5;
const RING_BOX = (RING_R * 2 * 64) / 52;
const MOUTH_AT: [number, number] = [170, 228];
const MOUTH_W = 30;
const LOOP_SEQ = [1, 2, 1, 3, 2, 0, 2, 1];

export function Rig({ pose, progress, render, size, mouth, lean, burst }: RigProps) {
  const k = size / CANVAS.w;
  const height = CANVAS.h * k;
  const ref = useRef<HTMLDivElement>(null);
  const still = render === 'static';
  const useLayers = render === 'rig' && (pose === 'idle' || pose === 'talk');
  const gaze = useLookAt(ref, render === 'rig');
  const lid = useBlink(useLayers);
  // the mouth is only drawn by the layers: no 5.5 Hz timer in images/static modes
  const viseme = useMouthLoop(useLayers ? mouth : null);

  const box = (b: Box): CSSProperties => ({
    position: 'absolute', left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k,
  });
  const origin = (name: string, b: Box) => {
    const [px, py] = RIG.pivots[name] ?? [b.x + b.w / 2, b.y + b.h / 2];
    return `${(px - b.x) * k}px ${(py - b.y) * k}px`;
  };

  const core = useLayers ? [RIG.core.cx, RIG.core.cy] : STATE_IMG[pose].core;
  const ringStyle: CSSProperties = {
    position: 'absolute',
    left: (core[0]! - RING_BOX / 2) * k,
    top: (core[1]! - RING_BOX / 2) * k,
    width: RING_BOX * k,
    height: RING_BOX * k,
  };

  const floatProps = still ? {} : P.float(pose === 'sleep');

  return (
    <div ref={ref} className={`mnemo-rig mnemo-rig--${render} mnemo-pose--${pose}`} style={{ width: size, height }}>
      {!still && <motion.div className="mnemo-shadow" aria-hidden="true"
        animate={{ scaleX: [1, 0.86, 1], opacity: [0.45, 0.3, 0.45] }}
        transition={P.loop(pose === 'sleep' ? P.FLOAT_SLEEP_S : P.FLOAT_S)} />}
      <motion.div className="mnemo-lean" animate={{ rotate: lean * 6, x: lean * 6 }} transition={still ? { duration: 0 } : { type: 'spring', stiffness: 80, damping: 14 }}>
        <motion.div className="mnemo-float" {...floatProps}>
          <Hops burst={burst} still={still}>
            {render === 'rig' && pose === 'happy' && <Halo k={k} core={core as [number, number]} />}
            <AnimatePresence initial={false}>
              {useLayers ? (
                <motion.div key="layers" className="mnemo-layer-stack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }} transition={P.fade}>
                  <Layers k={k} box={box} origin={origin} gaze={gaze} lid={lid} talking={pose === 'talk'}
                    viseme={viseme} progress={progress} ringStyle={ringStyle} />
                </motion.div>
              ) : (
                <motion.img key={`img-${pose}`} className="mnemo-state-img" alt="" aria-hidden="true" draggable={false}
                  src={url(STATE_IMG[pose].src1x)} srcSet={srcSet(STATE_IMG[pose])} style={box(STATE_IMG[pose])}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  transition={still ? { duration: 0 } : P.fade} />
              )}
            </AnimatePresence>
            {!useLayers && (
              <div style={ringStyle} className="mnemo-ring-wrap">
                <ProgressRing progress={progress} size={RING_BOX * k} still={still} />
                {pose === 'think' && !still && <div className="mnemo-orbit-wrap"><ThinkOrbit size={RING_BOX * k} /></div>}
              </div>
            )}
            {render === 'rig' && <Dust burst={burst} k={k} core={core as [number, number]} />}
            {pose === 'sleep' && !still && <Zzz k={k} />}
          </Hops>
        </motion.div>
      </motion.div>
    </div>
  );
}

interface LayersProps {
  k: number;
  box: (b: Box) => CSSProperties;
  origin: (name: string, b: Box) => string;
  gaze: { x: MotionValue<number>; y: MotionValue<number> };
  lid: MotionValue<number>;
  talking: boolean;
  viseme: number;
  progress: number;
  ringStyle: CSSProperties;
}

function Layers({ k, box, origin, gaze, lid, talking, viseme, progress, ringStyle }: LayersProps) {
  const L = (name: string, extra?: Record<string, unknown>, style?: CSSProperties) => {
    const b = LAYERS[name];
    if (!b) return null;
    const blend = RIG.blend[name];
    return (
      <motion.img key={name} className={`mnemo-l mnemo-l--${name}`} alt="" aria-hidden="true" draggable={false}
        src={url(b.src1x)} srcSet={srcSet(b)}
        style={{ ...box(b), transformOrigin: origin(name, b), mixBlendMode: blend as CSSProperties['mixBlendMode'], ...style }}
        {...extra} />
    );
  };
  // head turns toward the gaze, clamped (±12° budget split between head and eyes)
  const headRotate = useTransform(gaze.x, (v) => v * P.MAX_TILT_DEG * 0.45);
  const eyeX = useTransform(gaze.x, (v) => v * 4 * k);
  const eyeY = useTransform(gaze.y, (v) => v * 3 * k);
  const ringOpacity = 0.45 + progress * 0.55;
  const headPivot = RIG.pivots['head-mask'] ?? [160, 250];

  return (
    <motion.div className="mnemo-body" style={{ transformOrigin: `${150 * k}px ${400 * k}px` }} {...P.breathe}>
      {L('cloak-body')}
      {L('hem-glow', P.hemSway)}
      {L('hand-left', P.handFloat('left'))}
      {L('hand-right', P.handFloat('right'))}
      {L('progress-ring', undefined, { opacity: ringOpacity })}
      <div style={ringStyle} className="mnemo-ring-wrap mnemo-ring-wrap--rig">
        <ProgressRing progress={progress} size={(ringStyle.width as number) ?? 0} still={false} />
      </div>
      {L('core-orb', P.corePulse)}
      <motion.div className="mnemo-head" style={{ rotate: headRotate, transformOrigin: `${headPivot[0] * k}px ${headPivot[1] * k}px` }}>
        <motion.div className="mnemo-head-inner" style={{ transformOrigin: `${headPivot[0] * k}px ${headPivot[1] * k}px` }}
          {...(talking ? P.talkNod : { animate: { rotate: 0 } })}>
          {L('head-mask')}
          <motion.div className="mnemo-eyes" style={{ x: eyeX, y: eyeY }}>
            {L('eyes-open')}
          </motion.div>
          {L('eyelids', undefined, { scaleY: lid } as unknown as CSSProperties)}
          {talking && (
            <div className="mnemo-mouth-wrap" style={{ left: (MOUTH_AT[0] - MOUTH_W / 2) * k, top: (MOUTH_AT[1] - 7) * k }}>
              <Mouth viseme={viseme} width={MOUTH_W * k} />
            </div>
          )}
        </motion.div>
      </motion.div>
      <motion.div className="mnemo-feather" style={{ transformOrigin: `${(RIG.pivots.feather?.[0] ?? 152) * k}px ${(RIG.pivots.feather?.[1] ?? 88) * k}px` }}
        {...P.featherSway}>
        {L('feather')}
        {L('filament-light', P.filamentTwinkle)}
      </motion.div>
    </motion.div>
  );
}

function Hops({ burst, still, children }: { burst: number; still: boolean; children: ReactNode }) {
  const y = useMotionValue(0);
  const first = useRef(burst);
  useEffect(() => {
    if (still || burst === first.current) return;
    const a = animate(y, P.hops.y, P.hops.transition);
    return () => a.stop();
  }, [burst, still, y]);
  return <motion.div className="mnemo-hops" style={{ y }}>{children}</motion.div>;
}

function Halo({ k, core }: { k: number; core: [number, number] }) {
  const halo = FX.halo;
  if (!halo) return null;
  const s = 190 * k * 1.4;
  return (
    <motion.img className="mnemo-halo" src={url(halo.src)} alt="" aria-hidden="true"
      style={{ left: core[0] * k - s / 2, top: core[1] * k - s / 2, width: s, height: s }}
      initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 0.7, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} />
  );
}

/** Blender "memory dust" sprite strip, played once per burst. */
function Dust({ burst, k, core }: { burst: number; k: number; core: [number, number] }) {
  const dust = FX['memory-dust'];
  const [active, setActive] = useState(false);
  const first = useRef(burst);
  useEffect(() => {
    if (burst === first.current || !dust) return;
    setActive(true);
    const t = setTimeout(() => setActive(false), ((dust.frames ?? 24) / (dust.fps ?? 24)) * 1000 + 50);
    return () => clearTimeout(t);
  }, [burst, dust]);
  if (!active || !dust) return null;
  const frames = dust.frames ?? 24;
  const s = 300 * k;
  return (
    <div key={burst} className="mnemo-dust" aria-hidden="true"
      style={{
        left: core[0] * k - s / 2, top: core[1] * k - s / 2 - 40 * k, width: s, height: s,
        backgroundImage: `url(${url(dust.src)})`, backgroundSize: `${frames * 100}% 100%`,
        ['--mnemo-dust-frames' as string]: frames,
        animationDuration: `${frames / (dust.fps ?? 24)}s`,
      }} />
  );
}

function Zzz({ k }: { k: number }) {
  return (
    <div className="mnemo-zzz" aria-hidden="true" style={{ left: 205 * k, top: 70 * k, fontSize: 18 * k }}>
      <span>z</span><span>z</span><span>z</span>
    </div>
  );
}

function useMouthLoop(mouth: number | 'loop' | null): number {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (mouth !== 'loop') return;
    const t = setInterval(() => setI((n) => n + 1), 1000 / 5.5);
    return () => clearInterval(t);
  }, [mouth]);
  if (mouth === null) return 0;
  return mouth === 'loop' ? LOOP_SEQ[i % LOOP_SEQ.length]! : mouth;
}
