/**
 * Puts a 4x4 that has been placed somewhere onto the ground as it really is there. The place is one point with one slope. Between rocks and ruts four wheels never find that, and a wheel that begins
 * inside a rock is thrown out of it. So each wheel is let down from above like a drum: how high does it come to rest? Then the body is turned and lifted to fit all four, and the springs take up what
 * is left.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { clamp } from '../../core/math';
import { COLLIDES, type PhysicsWorld } from '../../physics/PhysicsWorld';
import { RayCaster } from '../../physics/RayCaster';
import type { Wheel } from '../parts/Wheel';

/** Where the rays go down, seen from above: shares of half the width of a tyre and of its radius. */
const ACROSS = [-0.775, 0, 0.775] as const;
const ALONG = [-0.9, -0.65, -0.35, 0, 0.35, 0.65, 0.9] as const;
/** And under the belly, metres to the left and ahead of the centre of mass. */
const BELLY = [-0.45, 0, 0.45].flatMap((x) => [-1.1, -0.55, 0, 0.55, 1.1].map((z) => [x, z] as const));
/** They begin so far above the hubs, and end so far below, metres. */
const ABOVE = 1;
const BELOW = 1.2;
/** The body is turned again and again until it fits. After so many times it does, to less than a millimetre. */
const TIMES = 3;
/** Of the way up that the springs have, a wheel may use this share from the start. */
const SPRINGS = 0.6;

/**
 * `belly` is how far its lowest place is below the centre of mass, metres. `turns`: it may be turned to fit the ground; otherwise it stays as it stands, and is only lifted. Returns how far each wheel
 * has to be up in its springs, metres, or null if there is no ground.
 */
export function standUp(physics: PhysicsWorld, body: RAPIER.RigidBody, wheels: readonly Wheel[], belly: number, turns: boolean): readonly number[] | null {
  caster ??= new RayCaster();
  const feet = wheels.map(() => 0);
  const [fl, fr, rl] = wheels as [Wheel, Wheel, Wheel];
  for (let k = 0; k < TIMES; k++) {
    look(body);
    for (const [i, w] of wheels.entries()) {
      const at = rest(physics, body, w);
      if (at === null) return null;
      feet[i] = at;
    }
    if (!turns) break;
    const [a, b, c, d] = feet as [number, number, number, number];
    const nose = (a + b - c - d) / 2 / (fl.spec.z - rl.spec.z);
    const side = (a + c - b - d) / 2 / (fl.spec.x - fr.spec.x);
    const middle = (a + b + c + d) / 4 - (nose * (fl.spec.z + rl.spec.z)) / 2;
    turn.multiply(tip.setFromAxisAngle(LEFT, -Math.atan(nose))).multiply(tip.setFromAxisAngle(AHEAD, Math.atan(side)));
    body.setRotation(turn, true);
    lift(body, middle);
  }
  if (turns) {
    look(body);
    for (const [i, w] of wheels.entries()) feet[i] = rest(physics, body, w) ?? feet[i]!;
  }
  let more = Math.max(...wheels.map((w, i) => feet[i]! - w.spec.travel.up * SPRINGS));
  for (const [x, z] of BELLY) {
    from.copy(at).addScaledVector(left, x).addScaledVector(up, ABOVE - belly).addScaledVector(ahead, z);
    if (caster.cast(physics, from, down, ABOVE, COLLIDES.wheels, body)) more = Math.max(more, ABOVE - caster.far);
  }
  if (more > 0) lift(body, more);
  else more = 0;
  return wheels.map((w, i) => clamp(feet[i]! - more, -w.spec.travel.down, w.spec.travel.up));
}

/** How far up from its place at rest the hub of a wheel comes to lie when it is let down from above, metres. */
function rest(physics: PhysicsWorld, body: RAPIER.RigidBody, { spec: { x, y, z, radius, width }, set, stiff }: Wheel): number | null {
  let highest = -Infinity;
  for (const a of ACROSS) for (const b of ALONG) {
    const aside = (a * width) / 2;
    const along = b * radius;
    from.copy(at).addScaledVector(left, x + aside).addScaledVector(up, y + ABOVE).addScaledVector(ahead, z + along);
    if (caster!.cast(physics, from, down, ABOVE + BELOW, COLLIDES.wheels, body)) highest = Math.max(highest, ABOVE - caster!.far + Math.sqrt(radius * radius - along * along));
  }
  return highest === -Infinity ? null : highest - set / stiff;
}

function look(body: RAPIER.RigidBody): void {
  at.copy(body.translation() as Vector3);
  turn.copy(body.rotation() as Quaternion);
  left.copy(LEFT).applyQuaternion(turn);
  up.set(0, 1, 0).applyQuaternion(turn);
  ahead.copy(AHEAD).applyQuaternion(turn);
  down.copy(up).negate();
}

function lift(body: RAPIER.RigidBody, far: number): void {
  up.set(0, 1, 0).applyQuaternion(turn);
  body.setTranslation(at.addScaledVector(up, far), true);
}

let caster: RayCaster | null = null;
const LEFT = new Vector3(1, 0, 0);
const AHEAD = new Vector3(0, 0, 1);
const at = new Vector3();
const turn = new Quaternion();
const tip = new Quaternion();
const left = new Vector3();
const up = new Vector3();
const ahead = new Vector3();
const down = new Vector3();
const from = new Vector3();
