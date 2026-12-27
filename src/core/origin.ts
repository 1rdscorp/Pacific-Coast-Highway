/**
 * Floating origin.
 *
 * Map coordinates are metres from the section origin and can reach many kilometres, where 32-bit
 * floats (GPU and physics engine) get too coarse and things start to shake. So physics and cameras
 * work in LOCAL coordinates: local = map - origin. When the player strays too far from the origin it
 * jumps to a nearby multiple of ORIGIN_STEP and everything local is shifted by the same amount.
 *
 *   map  x,z : used by all map data, `RoadPath`, `Ground`, and by objects placed under `World.root`
 *   local x,z: used by physics bodies, the camera, the scene root and shaders' world position
 *   y        : metres above mean sea level in both
 */
import { Emitter } from './events';

export const ORIGIN_STEP = 1024; // texture patterns must repeat in a divisor of this
const LIMIT = 1100;

export class FloatingOrigin {
  x = 0;
  z = 0;
  /** Fires after x/z changed. Add (dx, dz) to every local position. */
  readonly events = new Emitter<{ shift: { dx: number; dz: number } }>();

  toLocalX(mapX: number): number { return mapX - this.x; }
  toLocalZ(mapZ: number): number { return mapZ - this.z; }
  toMapX(localX: number): number { return localX + this.x; }
  toMapZ(localZ: number): number { return localZ + this.z; }

  /** Moves the origin near a map position. Returns true if it moved. A position that is no number is none: everything that is drawn or solid would be shifted out of the world for good. */
  focus(mapX: number, mapZ: number, force = false): boolean {
    if (!Number.isFinite(mapX + mapZ)) return false;
    if (!force && Math.abs(mapX - this.x) < LIMIT && Math.abs(mapZ - this.z) < LIMIT) return false;
    const nx = Math.round(mapX / ORIGIN_STEP) * ORIGIN_STEP;
    const nz = Math.round(mapZ / ORIGIN_STEP) * ORIGIN_STEP;
    if (nx === this.x && nz === this.z) return false;
    const dx = this.x - nx;
    const dz = this.z - nz;
    this.x = nx;
    this.z = nz;
    this.events.emit('shift', { dx, dz });
    return true;
  }
}
