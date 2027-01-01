/** One corner of a vehicle in its model: a wheel, and what holds it. */
import * as THREE from 'three';
import type { Wheel } from './parts/Wheel';
import { SpinningRim } from './SpinningRim';

/**
 * A hard landing pushes a wheel for roads up further than this for a moment. That is not drawn, or it would show through the bodywork. Metres. One that climbs over rocks has more room, and is drawn as far
 * up as its stop gives way.
 */
const HIGHEST = 0.1;
const highestOf = (wheel: Wheel | undefined): number => (wheel?.spec.envelope ? wheel.spec.travel.up + wheel.spec.travel.rubber : HIGHEST);

/** The origin of a wheel is in its middle if it is no further from its axle than this, and no further out along that, metres. */
const OFF = { beside: 0.01, along: 0.1 };

/** One corner of the car: `upright` goes up and down, steers and leans, `hub` inside it rolls. */
export interface Corner {
  upright: THREE.Group;
  hub: THREE.Group;
  rims: SpinningRim[];
  /** Where it was made, and how far above that and to the left of it it is now, metres. */
  rest: THREE.Vector3;
  up: number;
  aside: number;
  /** It is drawn no further up than this, metres. */
  highest: number;
  /** The wheel at the last physics tick. */
  was: { lift: number; steer: number; aside: number };
}

/**
 * Hangs a wheel and its caliper on an upright in the middle of the wheel, whatever they hang under in the model and
 * whichever way round they were made. The middle is the wheel's own origin, unless that is beside its axle or far out along it: a wheel is
 * round, so the middle of the box around it does as well.
 */
export function cornerOf(model: THREE.Object3D, wheel: THREE.Object3D, caliper: THREE.Object3D | undefined, moves: Wheel | undefined): Corner {
  const upright = new THREE.Group();
  const hub = new THREE.Group();
  model.add(upright);
  upright.add(hub);
  model.updateWorldMatrix(true, true);
  const middle = model.worldToLocal(new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3()));
  model.worldToLocal(wheel.getWorldPosition(upright.position));
  const { x, y, z } = middle.clone().sub(upright.position);
  if (Math.hypot(y, z) > OFF.beside || Math.abs(x) > OFF.along) upright.position.copy(middle);
  upright.updateWorldMatrix(true, true);
  hub.attach(wheel);
  if (caliper) upright.attach(caliper);
  const rims = allButTheTyre(wheel);
  for (const rim of rims) rim.castShadow = false; // that of the tyre hides it, and every part that casts one is drawn again for each shadow map
  const side = upright.position.x < 0 ? -1 : 1;
  return {
    upright, hub, rims: rims.map((rim) => SpinningRim.of(rim, hub, side)).filter((r) => !!r),
    rest: upright.position.clone(), up: 0, aside: 0, highest: highestOf(moves), was: { lift: 0, steer: 0, aside: 0 },
  };
}

/** The tyre is the largest part of a wheel. */
function allButTheTyre(wheel: THREE.Object3D): THREE.Mesh[] {
  const size = (m: THREE.Mesh) => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere!.radius;
  };
  const parts: THREE.Mesh[] = [];
  wheel.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
  return parts.sort((a, b) => size(b) - size(a)).slice(1);
}
