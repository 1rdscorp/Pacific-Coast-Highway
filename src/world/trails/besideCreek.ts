/** What the water of a creek does to the ground of a trail: soaked in the ford, and damp beside it, further in one place than in the next. */
import { smoothstep } from '../../core/math';
import { nearestOf, type BedPoint } from '../terrain/creekBeds';

/**
 * Soaked up to the first number over the water, metres, and dry from so much more on. Between the two it is damp, further up in some places than in others, and wheels carry the water so much further in their
 * tracks. Whatever its height, the ground is as dry as elsewhere so many metres beyond the water.
 */
const WET = { soaked: 0.03, dry: 0.1, ragged: 0.26, carried: 0.3, beyond: [1, 4.5] } as const;
/** Creeks matter to places that are this close to their water, metres. */
export const CREEK_REACH = WET.beyond[1];

/** Waves of 1 to 6 m, 0 to 1: where the edge of something is nowhere a line. */
export const raggedness = (x: number, z: number): number => 0.5 + 0.17 * (Math.sin(1.1 * x + 0.7 * z) + Math.sin(2.3 * z - 1.9 * x) + Math.sin(4.9 * x + 3.7 * z));

/** How wet the ground is at a place on the map that lies `high`, 0 to 1. `creek` are the points of creeks nearby, and `worn` is how much wheels have polished it. */
export function wetBeside(creek: readonly BedPoint[], x: number, z: number, high: number, worn: number): number {
  const q = creek.length ? nearestOf(creek, x, z) : null;
  if (!q) return 0;
  const far = raggedness(x + 7, z);
  const over = smoothstep(WET.soaked, WET.soaked + WET.dry + WET.ragged * far + WET.carried * worn, high - q.level);
  return (1 - over) * (1 - smoothstep(...WET.beyond, Math.hypot(q.x - x, q.z - z) - q.half + 2.5 * (0.5 - far) - worn));
}
