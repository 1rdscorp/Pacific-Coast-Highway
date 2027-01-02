/** What car, tractor and trailer do alike: they are put down on the road, tell where their tyres touch it, and answer to shifting by hand. */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Ground, GroundSample } from '../map/Ground';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Feet, Selector } from './parts/Feet';
import type { Wheel } from './parts/Wheel';
import { blinks, type TyreContact, type Vehicle } from './Vehicle';

/**
 * The physics engine looks this far ahead for things that the bodywork is about to hit, metres. Without it a corner that swings
 * into a guardrail can be so deep inside after one tick that it comes out on the other side.
 */
export const FORESIGHT = 0.2;

export interface Start { x: number; y: number; z: number; heading: number; speed: number }

/** Half the length and the width between four places around a spot, metres. */
export interface Span { ahead: number; aside: number }

/** Puts a body down square on the slope at a place on the map, its centre of mass `height` metres above the road, or with `span` on the slope between the four places around it. Tells what is under it. */
export function putDown(body: RAPIER.RigidBody, physics: PhysicsWorld, ground: Ground, { x, y, z, heading, speed }: Start, height: number, span?: Span): GroundSample | null {
  const g = ground.sample(x, z, y + 1);
  up.set(g?.nx ?? 0, g?.ny ?? 1, g?.nz ?? 0);
  forward.set(Math.sin(heading), 0, -Math.cos(heading));
  if (g && span) {
    const { ahead, aside } = span;
    left.set(forward.z, 0, -forward.x);
    const at = (along: number, across: number): number => ground.height(x + forward.x * along + left.x * across, z + forward.z * along + left.z * across, y + 1);
    const [fl, fr, rl, rr] = [at(ahead, aside), at(ahead, -aside), at(-ahead, aside), at(-ahead, -aside)];
    up.set(0, 1, 0).addScaledVector(forward, (rl + rr - fl - fr) / (4 * ahead)).addScaledVector(left, (fr + rr - fl - rl) / (4 * aside)).normalize();
  }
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
  t.wet = w.water.wet;
  t.water = w.depth;
  t.lifted = w.water.lifted;
}

/** For the lines of `details`: what a wheel stands on, and what the water there does to it. */
export function standsOn({ load, surface, water, depth }: Wheel): string {
  if (load <= 0) return 'air';
  const share = (v: number) => `${Math.round(v * 100)}%`;
  const puddle = depth > 0 ? `, ${depth.toFixed(1)} mm, ${share(water.lifted)} afloat` : '';
  return `${water.wet > 0 ? 'wet ' : ''}${surface}${puddle}${water.grip !== 1 ? `, ${share(water.grip)} grip` : ''}`;
}

/** The lamps that tell the driver how the headlights are switched, and what the turn signals do. */
export function showSwitches({ dash: { lamps }, outside }: Pick<Vehicle, 'dash' | 'outside'>): void {
  lamps.lowBeams = outside.headlights === 'low';
  lamps.highBeams = outside.headlights === 'high';
  lamps.leftArrow = blinks(outside, 'left');
  lamps.rightArrow = blinks(outside, 'right');
}

/** Slower than this a vehicle nearly stands, and the selector can be moved, m/s: a mile and a half an hour. */
const NEARLY_STANDS = 0.7;

/**
 * Shifting up (+1) and down (-1) while the vehicle stands moves the selector: down to reverse, and up to drive. Returns what to tell the player, or
 * null if that was meant for the gears.
 */
export function moveSelector(step: 1 | -1, now: { selector: Selector; gear: number; manual: boolean }, speed: number, feet: Feet): string | null {
  const { selector, gear, manual } = now;
  const stands = Math.abs(speed) < NEARLY_STANDS;
  if (selector === 'D' && (step > 0 || !stands || (manual && gear > 1))) return null;
  if (step < 0 && feet.reversedByHand) return 'Already in reverse';
  if (!stands && !(selector === 'R' && step < 0)) return step > 0 ? 'Stop first, then {shiftUp} selects Drive' : 'Stop first, then {shiftDown} selects reverse';
  feet.select(step > 0 ? 'D' : 'R');
  return step > 0 ? 'Drive: {throttle} pulls ahead, {brake} brakes' : 'Reverse: {throttle} backs up, {brake} brakes. {shiftUp} goes back to Drive.';
}

/** Why shifting up (+1) or down (-1) did not change the gear. */
export function refusal(why: 'no such gear' | 'too fast' | 'too slow', step: 1 | -1): string {
  if (why === 'no such gear') return step > 0 ? 'Already in the highest gear' : 'Already in the lowest gear. For reverse, stop first.';
  return why === 'too slow' ? 'Too slow for a higher gear' : 'Too fast for a lower gear';
}

const up = new Vector3();
const forward = new Vector3();
const left = new Vector3();
const turn = new Quaternion();
const basis = new Matrix4();
