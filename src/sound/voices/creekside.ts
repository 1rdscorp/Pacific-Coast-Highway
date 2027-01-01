/** Where the water of creeks comes from and how loud it is. No Web Audio here, so tests can use it. */
import { CREEK } from '../../config/trailSounds';
import { smoothstep } from '../../core/math';
import type { Creek } from '../../map/trail/Creeks';

export interface Brook {
  /** dBA at the ears, in the open, and the share of its power that comes from where it is steep, 0 to 1. */
  level: number;
  steep: number;
  /** Where most of it comes from: towards the east and the south, together at most 1. In the middle of a ford it comes from all around. */
  east: number;
  south: number;
  /** Metres to the nearest water, or as far as CREEK.reach. */
  nearest: number;
}

/** Nobody is nearer than this to what makes the noise, metres. */
const NEAREST = 1.2;

/**
 * A creek is a row of small sources, one for each metre of it. Every one is as loud as there is water, and as it is fast. So a steep step is heard from far, a quiet pool is not, and a ford that one comes nearer
 * to gets louder without a jump.
 */
export function listenToCreeks(creeks: readonly Creek[], x: number, y: number, z: number, out: Brook): Brook {
  let [sum, steep, east, south, nearest] = [0, 0, 0, 0, CREEK.reach as number];
  for (const creek of creeks) {
    if (!creek.near(x, z, CREEK.reach)) continue;
    const { points, speed } = creek;
    for (let k = 0; k < points.length; k++) {
      const p = points[k]!;
      const dx = p[0]! - x;
      const dz = p[1]! - z;
      const wide = p[3]!;
      const deep = p[4]!;
      const middle = Math.hypot(dx, dz);
      const far = Math.hypot(Math.max(middle - wide / 2, 0), p[2]! - y);
      if (far >= CREEK.reach || wide <= 0) continue;
      const near = Math.max(far, NEAREST);
      const power = ((wide / CREEK.wide) * (deep / CREEK.deep) * (Math.max(speed[k]!, CREEK.calm) / CREEK.calm) ** (CREEK.perTen / 10) * (1 - (far / CREEK.reach) ** 2)) / (near * near);
      sum += power;
      steep += power * smoothstep(CREEK.steep[0], CREEK.steep[1], speed[k]!);
      east += (power * dx) / Math.max(middle, NEAREST);
      south += (power * dz) / Math.max(middle, NEAREST);
      nearest = Math.min(nearest, far);
    }
  }
  out.level = sum > 0 ? CREEK.meter + 10 * Math.log10(sum) : -Infinity;
  out.steep = sum > 0 ? steep / sum : 0;
  out.east = sum > 0 ? east / sum : 0;
  out.south = sum > 0 ? south / sum : 0;
  out.nearest = nearest;
  return out;
}
