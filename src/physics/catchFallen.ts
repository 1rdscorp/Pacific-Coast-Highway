/**
 * Catches the player's vehicle when it has got through the ground, on a trail or beside the road. That happens to one car in 90 that falls down a cliff: the ground is solid from above only, and a car that comes down fast on
 * an edge can be so deep inside after one tick that nothing pushes it out any more. It would fall on inside the hill.
 */
import { Vector3 } from 'three';
import type { Ground } from '../map/Ground';
import type { VehicleBody } from '../vehicles/Vehicle';
import type { PhysicsWorld } from './PhysicsWorld';

/** Deeper than this under the ground its middle never is by right, metres. */
const DEEP = 0.5;
/** So far over the ground it is put back, metres at right angles to it: on its wheels it would be nearly as high. */
const ABOVE = 0.7;
/** The ground counts as no steeper than this, as the cosine, or it would be put high into the air at a cliff. */
const STEEPEST = 0.35;

/** After every tick. Puts it back onto the ground, and takes away the speed with which it was falling into it; along the ground it slides on. `bodies` are those that hang together. */
export function catchFallen(bodies: readonly VehicleBody[], physics: PhysicsWorld, ground: Pick<Ground, 'height' | 'sample'>): boolean {
  let lift = 0;
  for (const { rigid } of bodies) {
    const { x, y, z } = rigid.translation(place);
    const [mapX, mapZ] = [physics.toMapX(x), physics.toMapZ(z)];
    if (y > ground.height(mapX, mapZ, y) - DEEP) continue;
    const under = ground.sample(mapX, mapZ, y);
    if (!under || under.bridge) continue;
    const up = under.height - y + ABOVE / Math.max(under.ny, STEEPEST);
    if (up < lift) continue;
    lift = up;
    normal.set(under.nx, under.ny, under.nz);
  }
  if (!lift) return false;
  for (const { rigid } of bodies) {
    const at = rigid.translation(place);
    at.y += lift;
    rigid.setTranslation(at, true);
    speed.copy(rigid.linvel(place) as Vector3);
    rigid.setLinvel(speed.addScaledVector(normal, Math.max(0, -speed.dot(normal))), true);
  }
  return true;
}

const place = { x: 0, y: 0, z: 0 };
const normal = new Vector3();
const speed = new Vector3();
