/** What several cameras need. */
import * as THREE from 'three';
import type { VehicleBody } from '../vehicles/Vehicle';

/** A body that points further up or down than this has no useful heading: the sine of the angle. */
const LEVEL = 0.8;

/** Which way a body points, or `last` if it points up or down. */
export function yawOf({ object }: VehicleBody, last: number): number {
  forward.set(0, 0, 1).applyQuaternion(object.quaternion);
  return Math.abs(forward.y) < LEVEL ? Math.atan2(forward.x, forward.z) : last;
}

/** The number itself where it is clearly above 0, and otherwise 0, with a bend `soft` wide to either side in the place of a kink. */
export const atLeastZero = (v: number, soft: number): number => (v > soft ? v : v < -soft ? 0 : (v + soft) ** 2 / (4 * soft));

/** The part of a line, from and to, on which `at + way * t` is no further than `end` from 0. */
export function within(at: number, way: number, end: number): [number, number] {
  if (Math.abs(way) < 1e-6) return Math.abs(at) < end ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const [p, q] = [(-end - at) / way, (end - at) / way];
  return [Math.min(p, q), Math.max(p, q)];
}

const forward = new THREE.Vector3();
