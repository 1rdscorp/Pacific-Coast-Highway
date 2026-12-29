/** The outline of a vehicle, seen from above: corners and the middles of the long sides of each of its bodies, on the map. */
import { Vector3 } from 'three';
import type { FloatingOrigin } from '../core/origin';
import type { VehicleBody } from '../vehicles/Vehicle';
import type { Spot } from './types';

const CORNERS = [[1, 1], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, -1]] as const;
const at = new Vector3();

export function outlinesOf(bodies: readonly VehicleBody[], origin: Pick<FloatingOrigin, 'toMapX' | 'toMapZ'>): Spot[][] {
  return bodies.map(({ object, middle, width, length }) => CORNERS.map(([along, aside]) => {
    at.set(middle.x + (aside * width) / 2, middle.y, middle.z + (along * length) / 2).applyQuaternion(object.quaternion).add(object.position);
    return { x: origin.toMapX(at.x), z: origin.toMapZ(at.z) };
  }));
}
