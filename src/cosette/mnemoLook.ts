/**
 * Mnémo's look: one toon material for the whole body (zones come from the GLB's UV, see build_mnemo.py
 * merge_parts), a thin inverted-hull outline, and soft halos on the eyes and the heart.
 * 3 draw calls in all. Everything animated lives in shared uniforms, updated once per frame by Mnemo3D.
 */
import * as THREE from "three";

/** zone order = KINDS in mnemo3d/build_mnemo.py */
export const KIND = {
  cloak: 0, inner: 1, mask: 2, gold: 3, eyeDeep: 4, eye: 5, glint: 6, mouth: 7, dark: 8,
  core: 9, ring: 10, track: 11, orbit: 12, circuit: 13, feather: 14, filament: 15, eyeArc: 16,
} as const;

/** [base colour, emissive colour, emissive strength] per zone (same palette as the approved sheet) */
const ZONES: [string, string, number][] = [
  ["#1f2a40", "#000000", 0],     // cloak
  ["#0a0f1c", "#000000", 0],     // inner
  ["#ffffff", "#ffffff", 0.08],  // mask: pure white, flat bands, never greys out
  ["#d9a63e", "#d9a63e", 0.35],  // gold cracks
  ["#0b3442", "#0d6f86", 1.2],   // eye socket
  ["#3fe0f5", "#1fc8ea", 1.8],   // eye: stays cyan (not burnt white) on the white mask; the halo adds the glow
  ["#ffffff", "#ffffff", 3.0],   // glint
  ["#2a1622", "#000000", 0],     // mouth
  ["#151a26", "#000000", 0],     // hands, legs
  ["#c9fbff", "#7ff3ff", 6.0],   // core
  ["#7fe7ff", "#46e6ff", 4.0],   // progress ring
  ["#1d4c5a", "#1fa7c4", 0.6],   // ring track
  ["#bff6ff", "#7fe7ff", 3.0],   // orbit
  ["#6fe9ff", "#46e6ff", 3.0],   // circuit
  ["#dfe1e7", "#000000", 0],     // feather
  ["#cffaff", "#7ff3ff", 5.0],   // filament
  ["#0fb2d6", "#0aa6d0", 1.6],   // closed / happy eyes: a saturated cyan that reads on the white mask
];
/** glow at memoryProgress = 0 (fraction of full), per zone */
const LOW: Partial<Record<number, number>> = { 9: 0.3, 10: 0.55, 13: 0.25, 11: 0.6, 5: 1, 15: 0.6, 16: 1 };

export type LookUniforms = ReturnType<typeof makeUniforms>;

export function makeUniforms() {
  return {
    uTime: { value: 0 },
    uWave: { value: 1 },            // cape ripple amplitude (0 with reduced motion)
    uSway: { value: new THREE.Vector3() }, // cape lag, model space
    uProgress: { value: 0 },
    uFlow: { value: 1 },            // light running in the circuit (0 with reduced motion)
    uOutline: { value: 0.0015 },    // outline width per unit of depth (set from fov / canvas height)
    uCol: { value: ZONES.map(([c]) => new THREE.Color(c)) },
    uEmi: { value: ZONES.map(([, e]) => new THREE.Color(e)) },
    uEmiI: { value: ZONES.map(([, , s]) => s) },
  };
}

/** per frame: zone glow from progress, heart beat, asleep dimming */
export function updateGlow(u: LookUniforms, progress: number, beat: number, dim: boolean) {
  const sleepy = dim ? 0.45 : 1;
  ZONES.forEach(([, , s], k) => {
    const lo = LOW[k];
    let v = lo === undefined ? s : s * (lo + (1 - lo) * progress) * sleepy;
    if (k === KIND.core || k === KIND.ring) v *= 1 + 0.55 * beat;
    u.uEmiI.value[k] = v;
  });
  u.uProgress.value = progress;
}

const DECL_V = /* glsl */ `
attribute vec2 kindAttr;
uniform float uTime;
uniform float uWave;
uniform vec3 uSway;
varying float vKind;
varying float vExtra;
varying vec3 vRest;
`;
// before skinning, in model space (glTF: Y up, facing +Z). extra = cape weight (ring: its angle instead)
const DEFORM = /* glsl */ `
#include <begin_vertex>
vKind = floor(kindAttr.x + 0.5);
vExtra = kindAttr.y;
vRest = position;
float capeW = abs(vKind - 10.0) < 0.5 ? 0.0 : kindAttr.y;
if (capeW > 0.0) {
  float a = atan(position.x, position.z);
  float wv = sin(a * 5.0 + uTime * 2.3) * 0.6 + sin(a * 3.0 - uTime * 1.6 + 1.3) * 0.4;
  vec2 rad = normalize(position.xz + vec2(1e-5));
  transformed.xz += rad * wv * 0.011 * capeW * uWave;
  transformed.y += sin(a * 4.0 + uTime * 2.7) * 0.004 * capeW * uWave;
  transformed += uSway * capeW;
}
`;

function gradientMap() {
  const t = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** the body: flat toon bands, per-zone colour and glow, cape ripple, progress arc, light in the circuit */
export function bodyMaterial(u: LookUniforms) {
  const m = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: gradientMap(), side: THREE.DoubleSide }); // the feather vane is one face thick
  m.name = "M_MnemoToon";
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = DECL_V + sh.vertexShader.replace("#include <begin_vertex>", DEFORM);
    sh.fragmentShader = /* glsl */ `
uniform vec3 uCol[17];
uniform vec3 uEmi[17];
uniform float uEmiI[17];
uniform float uTime;
uniform float uProgress;
uniform float uFlow;
varying float vKind;
varying float vExtra;
varying vec3 vRest;
` + sh.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `
#include <color_fragment>
int kind = int(vKind + 0.5);
if (kind == 10 && vExtra > uProgress) discard;   // progress arc: only the part already restored
diffuseColor.rgb = uCol[kind];`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance = uEmi[kind] * uEmiI[kind];
if (kind == 13) {   // pulses of light running along the circuit (it spans about ±112° around the bell)
  float s = atan(vRest.x, vRest.z) / 3.9 + 0.5;
  float p1 = smoothstep(0.88, 1.0, fract(s - uTime * 0.22));
  float p2 = smoothstep(0.88, 1.0, fract(s - uTime * 0.22 + 0.5)) * step(0.5, uProgress);
  totalEmissiveRadiance += vec3(0.7, 1.0, 1.0) * (p1 * p1 + p2 * p2) * uFlow * (2.5 + 5.0 * uProgress);
}`);
  };
  m.customProgramCacheKey = () => "mnemo-toon";
  return m;
}

/** inverted hull: the same skinned mesh, back faces pushed out ≈ 1.5 px, only around cloth, mask, hands */
export function outlineMaterial(u: LookUniforms) {
  const m = new THREE.MeshBasicMaterial({ color: "#060a14", side: THREE.BackSide });
  m.name = "M_MnemoOutline";
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = DECL_V + "uniform float uOutline;\n" + sh.vertexShader
      .replace("#include <begin_vertex>", DEFORM)
      .replace("#include <project_vertex>", /* glsl */ `
#include <project_vertex>
float edged = (vKind < 0.5 || abs(vKind - 2.0) < 0.5 || abs(vKind - 8.0) < 0.5) ? 1.0 : 0.0; // feather: a thin vane, the hull would cover it
vec3 nView = normalize(normalMatrix * objectNormal);
mvPosition.xyz += nView * uOutline * max(-mvPosition.z, 0.3);
gl_Position = edged > 0.5 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);`);
  };
  m.customProgramCacheKey = () => "mnemo-outline";
  return m;
}

/** eyes + heart: a few soft sprites (one draw call), placed on the bones every frame */
export function makeHalos(count: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("size", new THREE.BufferAttribute(new Float32Array(count), 1));
  g.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(count), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 }, uColor: { value: new THREE.Color("#3fe3ff") } },
    vertexShader: /* glsl */ `
attribute float size;
attribute float alpha;
uniform float uScale;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * uScale / max(-mv.z, 0.05);
  vA = alpha;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-d * d * 3.5) * (1.0 - d) * vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);   // tints what is behind (the white mask): reads as a glow
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.name = "MnemoHalos";
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  pts.raycast = () => {};
  return pts;
}
