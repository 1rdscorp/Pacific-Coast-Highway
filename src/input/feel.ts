/**
 * From what a stick, a trigger, a pedal or a steering wheel reads to what it means. The numbers are in config/controls.ts under FEEL, and the
 * dials that the player turns come in as arguments.
 */
import type { VehicleKind } from '../vehicles/Vehicle';
import { DIALS, FEEL } from '../config/controls';
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';

/** What is left of a way after nothing happens at its beginning and at its end, 0 to 1. It starts from 0 there, without a jump. */
export const between = (way: number, rest: number, end: number): number => clamp((way - rest) / (1 - rest - end), 0, 1);

/** Straight near the middle and steeper towards the end. A plain power would be dead in the very middle, where most of the steering happens. */
const bent = (way: number, straight: number): number => straight * way + (1 - straight) * way ** 3;

/**
 * How far a stick that is `way` off the middle, -1 to 1, wants to steer. `dead` is what counts as the middle. `strength` is the player's dial: at 1 the
 * beginning is as straight as in FEEL, and all the way up it is a straight line.
 */
export function steeringOf(way: number, dead: number, strength: number): number {
  const { end, straight } = FEEL.stick;
  const begins = straight ** (1 - Math.log(strength) / Math.log(DIALS.stickSteering.most));
  return Math.sign(way) * bent(between(Math.abs(way), dead, end), Math.min(begins, 1));
}

/** Where a stick points that looks around: to the right and up, -1 to 1 each. */
export function lookOf(x: number, y: number): [x: number, y: number] {
  const { rest, end, straight } = FEEL.look;
  const way = Math.hypot(x, y);
  const k = way > 0 ? bent(between(way, rest, end), straight) / way : 0;
  return [x * k, y * k];
}

/**
 * How far the steering wheel in the vehicle is turned, as a share of the way to its end stop, -1 to 1, when a real one is at `at` of its own way.
 * `half` is how far that one turns to each side, and `lock` the vehicle's, in the same unit. In the first half of its way the vehicle's
 * wheel turns along with it, one to one or `strength` times as far. If that would not bring it to the end stop, it gets faster from there on:
 * at the end of the real wheel it always is all the way over.
 */
export function wheelOf(at: number, half: number, lock: number, strength: number): number {
  const { ends } = PHYSICS.rim.stop;
  const step = (strength * half * ends) / lock;
  const way = at / ends;
  if (step >= 1) return clamp(step * way, -1, 1);
  return clamp(step * way + (1 - step) * Math.sign(at) * Math.max(0, 2 * Math.abs(way) - 1) ** 2, -1, 1);
}

/** Where on its way, 0 to 1, a real steering wheel is when that of the vehicle has come to its end: there the motor stops it. */
export const stopOf = (half: number, lock: number, strength: number): number => Math.min(PHYSICS.rim.stop.ends, lock / (strength * half));

/** How hard a brake pedal or trigger brakes. `pressure` is the player's dial: the higher, the harder it has to be pressed. */
export const brakingOf = (way: number, vehicle: VehicleKind, pressure: number): number => way ** (FEEL.brake[vehicle] * pressure);
