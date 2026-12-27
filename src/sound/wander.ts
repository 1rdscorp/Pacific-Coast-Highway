/** Something that wanders about by chance and never jumps: gusts of wind, the grain of a road. The same place or time always gives the same. */
import { dice } from '../core/dice';
import { lerp } from '../core/math';

/** -1 to 1, changing about once for each whole number of `at`. `kind` tells one from the other. */
export function wander(at: number, kind = 0): number {
  const k = Math.floor(at);
  const t = at - k;
  return 2 * lerp(dice(k, kind), dice(k + 1, kind), t * t * (3 - 2 * t)) - 1;
}
