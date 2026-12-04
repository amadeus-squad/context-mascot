/** Places of the world Cosette reacts to: see world.ts. */
import type { PlaceKey } from "./lines";
import { PLACES } from "./world";

/** first place within reach that was not visited yet */
export function placeAt(x: number, z: number, visited: ReadonlySet<string>): PlaceKey | null {
  for (const p of PLACES) {
    if (visited.has(p.key)) continue;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return p.key;
  }
  return null;
}
