/** What car, tractor and trailer do alike: they are put down on the road, tell where their tyres touch it, and answer to E and Q. */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Ground, GroundSample } from '../map/Ground';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Wheel } from './parts/Wheel';
import type { TyreContact } from './Vehicle';

/**
 * The physics engine looks this far ahead for things that the bodywork is about to hit, metres. Without it a corner that swings
 * into a guardrail can be so deep inside after one tick that it comes out on the other side.
 */
export const FORESIGHT = 0.2;

export interface Start { x: number; y: number; z: number; heading: number; speed: number }

/** Puts a body down square on the slope at a place on the map, its centre of mass `height` metres above the road. Tells what is under it. */
export function putDown(body: RAPIER.RigidBody, physics: PhysicsWorld, ground: Ground, { x, y, z, heading, speed }: Start, height: number): GroundSample | null {
  const g = ground.sample(x, z, y + 1);
  up.set(g?.nx ?? 0, g?.ny ?? 1, g?.nz ?? 0);
  forward.set(Math.sin(heading), 0, -Math.cos(heading));
  forward.addScaledVector(up, -forward.dot(up)).normalize();
  turn.setFromRotationMatrix(basis.makeBasis(left.crossVectors(up, forward), up, forward));
  moveTo(body, { x: physics.toLocalX(x + up.x * height), y: y + up.y * height, z: physics.toLocalZ(z + up.z * height) }, turn, forward.multiplyScalar(speed));
  return g;
}

/** Puts a body somewhere, rolling at a speed, with everything forgotten that has pulled at it. */
export function moveTo(body: RAPIER.RigidBody, at: RAPIER.Vector, turn: RAPIER.Rotation, velocity: RAPIER.Vector): void {
  body.setEnabled(true); // Rapier switches a body off when something has gone very wrong
  body.setTranslation(at, true);
  body.setRotation(turn, true);
  body.setLinvel(velocity, true);
  body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  body.resetForces(true);
  body.resetTorques(true);
}

/** Tells the rest of the game where a tyre touches the road, and how. `at` is the centre of mass of the body it carries. */
export function touchDown(t: TyreContact, w: Wheel, at: RAPIER.Vector, physics: PhysicsWorld): void {
  t.touching = w.load > 0;
  if (!t.touching) return;
  t.x = physics.toMapX(at.x + w.contact.x);
  t.y = at.y + w.contact.y;
  t.z = physics.toMapZ(at.z + w.contact.z);
  t.nx = w.normal.x; t.ny = w.normal.y; t.nz = w.normal.z;
  t.surface = w.surface;
  t.load = w.load;
  t.speed = Math.hypot(w.vx, w.vy);
  t.slide = w.slide;
}

/** Why E (+1) or Q (-1) did not change the gear. */
export function refusal(why: 'no such gear' | 'too fast' | 'too slow', step: 1 | -1): string {
  if (why === 'no such gear') return step > 0 ? 'Already in the highest gear' : 'Already in the lowest gear';
  return why === 'too slow' ? 'Too slow for a higher gear' : 'Too fast for a lower gear';
}
export const NOT_FORWARD = 'E and Q change gears while you drive forward';

const up = new Vector3();
const forward = new Vector3();
const left = new Vector3();
const turn = new Quaternion();
const basis = new Matrix4();
