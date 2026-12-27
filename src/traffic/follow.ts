/**
 * How hard somebody speeds up or brakes behind somebody else, m/s^2: the "improved intelligent driver model" with the "constant-acceleration heuristic" of Martin Treiber and Arne Kesting
 * (arxiv.org/abs/0912.3613 and 1408.5498).
 */
import { TRAFFIC } from '../config/traffic';

/** What they like: speeding up, braking (both above 0), the gap when both stand, and the time gap. */
export interface Taste { accel: number; brake: number; stands: number; gap: number }

/**
 * `free` is what the driver would do on an empty road, `room` the metres to the one in front, who drives at `theirs` and speeds up with `theirsUp`, which is below 0 while braking. Somebody who comes towards
 * them has a speed below 0.
 */
export function follow(speed: number, free: number, { accel, brake, stands, gap }: Taste, room: number, theirs: number, theirsUp: number): number {
  const metres = Math.max(room, 0.1);
  const closing = speed - theirs;
  const wanted = stands + Math.max(0, speed * gap + (speed * closing) / (2 * Math.sqrt(accel * brake)));
  const z = wanted / metres;
  let simple: number;
  if (free > 0) simple = z >= 1 ? accel * (1 - z * z) : free * (1 - z ** Math.min(50, (2 * accel) / Math.max(free, 1e-3)));
  else simple = z >= 1 ? free + accel * (1 - z * z) : free;
  // What would just do if the one in front goes on like this. The first case holds only while that one brakes: for one that stands it would be 0 / 0, and nobody would brake at all.
  const up = Math.min(theirsUp, accel);
  const calm = up < 0 && theirs * closing <= -2 * metres * up
    ? (speed * speed * up) / (theirs * theirs - 2 * metres * up) : up - (closing > 0 ? closing * closing : 0) / (2 * metres);
  if (simple >= calm) return simple;
  return (1 - TRAFFIC.cool) * simple + TRAFFIC.cool * (calm + brake * Math.tanh((simple - calm) / brake));
}
