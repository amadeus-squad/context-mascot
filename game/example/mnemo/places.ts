/**
 * Places of the ecctrl test map (example/map/TestMap.tsx) that Cosette reacts to, once each,
 * when the hero comes within `r` metres (ground plane x/z). Texts: lines.fr.json → "places".
 */
export const PLACES: readonly { key: PlaceKey; x: number; z: number; r: number }[] = [
  { key: "sphere", x: 0, z: 0, r: 13 },        // rotating ball + circle stair
  { key: "jumps", x: -25, z: 0, r: 7 },        // ramp jumps (both sides)
  { key: "jumps", x: 25, z: 0, r: 7 },
  { key: "bumps", x: -37, z: -41, r: 12 },     // strips of bumps
  { key: "ice", x: -35, z: -75, r: 12 },       // friction 0 floor
  { key: "sticky", x: -35, z: -105, r: 12 },   // negative friction floor
  { key: "ramps", x: 35, z: -90, r: 15 },      // 10° → 45° ramps
  { key: "platforms", x: 35, z: -45, r: 14 },  // moving platforms + rotating bar
  { key: "halfpipe", x: 0, z: -135, r: 16 },   // U ramp
  { key: "tower", x: 0, z: 110, r: 14 },       // 100 m pillar + pillar jumps
  { key: "pyramid", x: -40, z: 112, r: 8 },    // cube pyramid + blocks
  { key: "balls", x: 40, z: 113, r: 9 },       // ball pit
  { key: "seesaw", x: 0, z: 145, r: 16 },      // giant seesaw
]; 

import type { PlaceKey } from "./lines";

/** first place within reach that was not visited yet */
export function placeAt(x: number, z: number, visited: ReadonlySet<string>): PlaceKey | null {
  for (const p of PLACES) {
    if (visited.has(p.key)) continue;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return p.key;
  }
  return null;
}
