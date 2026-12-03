import * as THREE from "three";

/**
 * Where the player is, written every frame by EcctrlWrapper (one line), read by Mnémo.
 * A plain mutable object: no React re-render, no allocation per frame.
 */
export const playerBus = {
  /** follow point of whatever the player drives (character or vehicle), ~0.5 above its centre */
  pos: new THREE.Vector3(),
  /** local "up" (the map has custom gravity zones) */
  up: new THREE.Vector3(0, 1, 0),
  controller: "ecctrl" as string,
  ready: false,
  /** seconds since the player last moved noticeably */
  stillFor: 0,
  _last: new THREE.Vector3(),

  update(pos: THREE.Vector3, up: THREE.Vector3, controller: string, delta: number) {
    if (pos.lengthSq() === 0) return;
    if (!this.ready) this._last.copy(pos);
    this.ready = true;
    this.controller = controller;
    this.up.copy(up).normalize();
    const moved = this._last.distanceToSquared(pos) > 0.0004;
    this.stillFor = moved ? 0 : this.stillFor + delta;
    this._last.copy(pos);
    this.pos.copy(pos);
  },
};
