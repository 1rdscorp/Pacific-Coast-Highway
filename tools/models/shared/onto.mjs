// Finds places on a shell, to put things there: badges, handles, lamps, wipers.
import { root } from './curves.mjs';
import { slope, vec } from './skin.mjs';

/** The point { p, n } where a line of sight from one place to another meets the surface of a formula, and the way it faces there. */
export function onto(formula, from, to) {
  const at = (t) => from.map((v, k) => v + (to[k] - v) * t);
  const off = (t) => formula(...at(t));
  const STEP = 0.004;
  let t = 0;
  while (off(t) > 0 && t < 1) t += STEP;
  const p = at(root(off, t - STEP, t));
  return { p, n: vec.unit(slope(formula, p)) };
}
