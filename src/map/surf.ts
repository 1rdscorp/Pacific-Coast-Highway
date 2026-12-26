/**
 * What the map knows about the water near the shore, four bytes for every cell, ready for a texture:
 *
 * - red: metres to the water line, in quarters, with 128 for the line itself and more over water; it ends at 31.5 m
 * - green: how likely waves break here
 * - blue: how milky the water is, stirred up by breaking waves or by sand
 * - alpha: how open the place is to the swell; land and rocks up the swell give shelter
 *
 * No DOM or Three.js here, so workers and tests can use it.
 */
import { inflate, shoreMetres } from './decode';
import type { MapFrame } from './types';

export interface SurfMap extends Omit<MapFrame, 'file'> { bytes: Uint8Array }

/** The byte in red for a distance in metres. */
const lineByte = (metres: number): number => Math.max(0, Math.min(254, Math.round(metres * 4) + 128));

/**
 * Reads surf.bin. Red and green have a value for every cell, blue and alpha for every other one in both directions; every row is
 * stored as differences from the one above. `every` = 2 keeps every other cell only, for a quarter of the memory.
 */
export async function decodeSurf(file: Uint8Array, frame: MapFrame, every: 1 | 2 = 1): Promise<SurfMap> {
  const { w, h } = frame;
  const raw = await inflate(file);
  const [half, low] = [w / 2, h / 2];
  const blue = 2 * w * h;
  const alpha = blue + half * low;
  if (raw.length !== alpha + half * low) throw new Error('surf.bin has the wrong size');
  for (const [from, width, rows] of [[0, w, h], [w * h, w, h], [blue, half, low], [alpha, half, low]] as const) {
    for (let k = from + width; k < from + width * rows; k++) raw[k] = raw[k]! + raw[k - width]!; // bytes wrap by themselves
  }
  const [cols, rows] = [w / every, h / every];
  const bytes = new Uint8Array(cols * rows * 4);
  const between = 2 / every - 1; // 1 where cells lie between the coarse ones, else 0
  for (let r = 0, out = 0; r < rows; r++) {
    const line = r * every * w;
    const r0 = (r * every) >> 1;
    const down = r & between && r0 + 1 < low ? half : 0;
    for (let c = 0; c < cols; c++, out += 4) {
      const k = line + c * every;
      const c0 = (c * every) >> 1;
      const right = c & between && c0 + 1 < half ? 1 : 0;
      const q = r0 * half + c0;
      bytes[out] = raw[k]!;
      bytes[out + 1] = raw[w * h + k]!;
      bytes[out + 2] = (raw[blue + q]! + raw[blue + q + right]! + raw[blue + q + down]! + raw[blue + q + down + right]! + 2) >> 2;
      bytes[out + 3] = (raw[alpha + q]! + raw[alpha + q + right]! + raw[alpha + q + down]! + raw[alpha + q + down + right]! + 2) >> 2;
    }
  }
  return { x0: frame.x0, z0: frame.z0, step: frame.step * every, w: cols, h: rows, bytes };
}

/** For sections without surf.bin: an even belt of surf along the whole shore, worked out from the distance alone. */
export function guessSurf(shore: Uint8Array, frame: MapFrame): SurfMap {
  const { x0, z0, step, w, h } = frame;
  const look = new Uint8Array(256 * 4);
  for (let v = 0; v < 256; v++) {
    const away = shoreMetres(v);
    const surf = Math.max(0, Math.min(1, 1 - away / 45));
    look.set([lineByte(away), 200 * surf, 90 * surf, 255], v * 4);
  }
  const bytes = new Uint8Array(w * h * 4);
  for (let k = 0; k < w * h; k++) for (let b = 0; b < 4; b++) bytes[k * 4 + b] = look[shore[k]! * 4 + b]!;
  return { x0, z0, step, w, h, bytes };
}
