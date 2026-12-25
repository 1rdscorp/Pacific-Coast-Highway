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

const forward = new THREE.Vector3();
