/**
 * Everything that depends on the world Cosette lives in. The rest of src/cosette (model, look,
 * animation, voice, lines) is the character itself and does not change from one world to another.
 *
 * To place Cosette in a scene of the main project:
 *  1. render <MnemoCompanion /> inside the R3F <Canvas> and <MnemoHud /> next to it (HUD, bubble, voice);
 *  2. every frame, give her the player's position: playerBus.update(pos, up, "walk", delta);
 *  3. fill in the coordinates below with places of the new world (x, y, z in metres, y up).
 */

/** Where the faded memories wait, on the ground. One entry per memory to find. */
export const MEMORY_SPOTS: readonly [number, number, number][] = [
  [12, 1.2, -48],
  [-18, 1.2, -24],
  [16, 1.2, 16],
  [-12, 1.2, 52],
  [6, 1.2, 82],
];

/** Where Cosette sleeps until the player finds her (only with FIND_MODE in useMnemoStore). */
export const SLEEP_SPOT: [number, number, number] = [-11, 0.45, -42];

/**
 * Spots Cosette reacts to once each, when the player comes within `r` metres (ground plane x/z).
 * Keys and texts: lines.fr.json → "places". Empty until the new world defines its places.
 */
export const PLACES: readonly { key: import("./lines").PlaceKey; x: number; z: number; r: number }[] = [];
