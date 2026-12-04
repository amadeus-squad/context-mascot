import * as THREE from "three";
import { useMemo, type RefObject } from "react";

export type Trick = "flip" | "spin" | "barrel";

const DURATION: Record<Trick, number> = { flip: 1.0, spin: 0.85, barrel: 0.95 };
const TRICKS: Trick[] = ["flip", "spin", "barrel", "flip"];
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/**
 * Procedural flight layered on top of the clips, on an inner group pivoting at Mnémo's body centre:
 * hovering bob + figure-of-eight drift, banking into turns, and now and then an acrobatic trick
 * (backflip, spin, barrel roll). Everything stays still with prefers-reduced-motion.
 */
export function useFlight(flight: RefObject<THREE.Group | null>, centre: number, reduced: boolean) {
  return useMemo(() => {
    const st = {
      trick: null as Trick | null,
      start: 0,
      queued: null as Trick | null,
      next: 4 + Math.random() * 4,
      bank: 0,
      prev: new THREE.Vector3(),
      hasPrev: false,
      right: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    };
    return {
      /** force a trick right now (e.g. a memory was found) */
      trigger(t: Trick) {
        st.queued = t;
      },
      isBusy: () => st.trick !== null,
      update(now: number, dt: number, body: THREE.Object3D, opts: { busy: boolean }) {
        const f = flight.current;
        if (!f) return;
        if (reduced) {
          f.position.set(0, centre, 0);
          f.rotation.set(0, 0, 0);
          st.trick = null;
          return;
        }
        // banking: lean into the sideways motion (in Mnémo's own right axis)
        if (st.hasPrev && dt > 0) {
          st.vel.copy(body.position).sub(st.prev).divideScalar(dt);
          st.right.set(1, 0, 0).applyQuaternion(body.quaternion);
          const lateral = st.vel.dot(st.right);
          st.bank += (THREE.MathUtils.clamp(-lateral * 0.09, -0.55, 0.55) - st.bank) * (1 - Math.exp(-4 * dt));
        }
        st.prev.copy(body.position);
        st.hasPrev = true;

        // tricks
        if (!st.trick) {
          const t = st.queued ?? (now >= st.next && !opts.busy ? TRICKS[Math.floor(Math.random() * TRICKS.length)]! : null);
          if (t) {
            st.trick = t;
            st.start = now;
            st.queued = null;
          }
        }
        let rx = 0, ry = 0, rz = 0, hop = 0;
        if (st.trick) {
          const u = Math.min((now - st.start) / DURATION[st.trick], 1);
          const a = ease(u) * Math.PI * 2;
          hop = Math.sin(Math.PI * u) * (st.trick === "flip" ? 0.28 : 0.14);
          if (st.trick === "flip") rx = -a;
          else if (st.trick === "spin") ry = a;
          else rz = a;
          if (u >= 1) {
            st.trick = null;
            st.next = now + 5 + Math.random() * 6;
          }
        }

        // hover: bob + small figure-of-eight
        const bob = Math.sin(now * 1.7) * 0.06;
        f.position.set(Math.sin(now * 0.8) * 0.07, centre + bob + hop, Math.sin(now * 1.6) * 0.03);
        f.rotation.set(rx + Math.sin(now * 1.7 + 0.8) * 0.05, ry, rz + st.bank + Math.sin(now * 0.8) * 0.06);
      },
    };
  }, [flight, centre, reduced]);
}
