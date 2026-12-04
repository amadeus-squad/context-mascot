import * as THREE from "three";

/**
 * Where the player is, written every frame by the host world (playerBus.update, one line), read by Mnémo.
 * A plain mutable object: no React re-render, no allocation per frame.
 */
export const playerBus = {
  /** follow point of whatever the player drives (character or vehicle), ~0.5 above its centre */
  pos: new THREE.Vector3(),
  /** local "up" (the map has custom gravity zones) */
  up: new THREE.Vector3(0, 1, 0),
  /** "walk" on foot, anything else = a vehicle (faster threshold for her reactions) */
  controller: "walk" as string,
  ready: false,
  /** seconds since the player last moved noticeably */
  stillFor: 0,
  /** smoothed speed along the ground and along "up" (m/s), for Cosette's quick reactions */
  speed: 0,
  vUp: 0,
  _last: new THREE.Vector3(),
  _d: new THREE.Vector3(),

  update(pos: THREE.Vector3, up: THREE.Vector3, controller: string, delta: number) {
    if (pos.lengthSq() === 0) return;
    if (!this.ready) this._last.copy(pos);
    this.ready = true;
    this.controller = controller;
    this.up.copy(up).normalize();
    const moved = this._last.distanceToSquared(pos) > 0.0004;
    this._d.copy(pos).sub(this._last);
    if (delta > 0 && this._d.lengthSq() < 25) { // > 5 m in a frame = respawn / teleport: not a speed
      const vUp = this._d.dot(this.up) / delta;
      const ground = this._d.addScaledVector(this.up, -this._d.dot(this.up)).length() / delta;
      const k = 1 - Math.exp(-10 * delta);
      this.vUp += (vUp - this.vUp) * k;
      this.speed += (ground - this.speed) * k;
    }
    this.stillFor = moved ? 0 : this.stillFor + delta;
    this._last.copy(pos);
    this.pos.copy(pos);
  },
};
