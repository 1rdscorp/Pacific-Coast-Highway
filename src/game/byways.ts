/** What the game has to say and to know about the smaller roads: where a drive on one begins, and its name. */
import type { Vector3 } from 'three';
import { PHYSICS } from '../config/physics';
import { METRES_PER_MILE } from '../core/math';
import type { DriveInput } from '../input/Input';
import type { Byway } from '../map/Byway';
import type { Compass, Difficulty, TrailShape } from '../map/types';
import type { Walk } from '../vehicles/speedPlan';
import type { Drive, Vehicle, VehicleKind } from '../vehicles/Vehicle';

/** Where one sets out on it: from the highway, and at the other end if it comes back there and one wants to go the other way. */
export const beginningOf = (byway: Byway, direction: 1 | -1): [s: number, direction: 1 | -1, d: undefined, byway: Byway] => (
  direction < 0 && byway.returns ? [byway.length, -1, undefined, byway] : [0, 1, undefined, byway]);

/** How difficult a trail is, for somebody who sits in such a vehicle. */
const TRAILS: Record<Difficulty, string> = { easy: 'an easy trail', medium: 'a trail of medium difficulty', difficult: 'a difficult trail' };
/** And for somebody who has come without a 4x4. Slowly driven, a car gets round the easy one. */
const warns = (level: Difficulty, vehicle: VehicleKind): string => (vehicle === '4x4' ? '' : vehicle === 'car' && level === 'easy' ? '. Made for 4x4s: go slowly' : '. Only a 4x4 gets through');

/** What a player is told who has turned into it. */
export function introduce({ name, length, kind, returns, level }: Byway, vehicle: VehicleKind): string {
  const miles = length / METRES_PER_MILE;
  if (level) return `${name}: ${TRAILS[level]}, ${miles.toFixed(1)} miles${warns(level, vehicle)}`;
  const long = miles < 0.2 ? '' : `, ${miles.toFixed(1)} miles${kind === 'dirt' ? ' of dirt road' : ''}`;
  return `${name}${long}${returns ? ', back to the highway' : ', a dead end with room to turn around'}${vehicle === 'truck' ? '. It is tight for a long trailer' : ''}`;
}

/** Why auto-drive cannot be had here, or null. It keeps to the middle and slows down for bends, and knows nothing of ledges, lockers, or the better line past a rock. */
export function noAutodrive(byway: Byway | null, vehicle: VehicleKind): string | null {
  if (!byway?.level) return null;
  if (vehicle !== '4x4') return 'Auto-drive takes this trail only in a 4x4';
  return byway.level === 'easy' ? null : 'Auto-drive does not know this trail. Here you drive.';
}

/** What auto-drive shifts a 4x4 to, which is now in `drive`: it takes trails in 4H, never crawls in 4L, and does not drive on pavement with all four wheels. */
export function driveFor(byway: Byway | null, drive: Drive): Drive {
  if (byway?.level) return '4H';
  return byway?.kind !== 'dirt' ? '2H' : drive === '4L' ? '4H' : drive;
}

/** From any place of the lever of a transfer case to any other, it takes no more than so many steps. */
const SHIFTS = 2;
/** How far down auto-drive has the brake to come to a pace at which the lever can be moved, 0 to 1. */
const SLOWS = 0.15;

/** Once per frame auto-drive sees to it that a 4x4 is in the drive that this road asks for. Out of 4L it only goes when the vehicle nearly stands, so it slows down for that. Tells whether all is well. */
export function shiftFor(vehicle: Pick<Vehicle, 'dash' | 'command'>, byway: Byway | null, pedals: Pick<DriveInput, 'throttle' | 'brake'>): boolean {
  const { offroad } = vehicle.dash;
  if (!offroad) return true;
  const wanted = driveFor(byway, offroad.drive);
  for (let k = 0; k < SHIFTS && offroad.drive !== wanted; k++) vehicle.command('driveMode');
  if (offroad.drive === wanted) return true;
  pedals.throttle = 0;
  pedals.brake = Math.max(pedals.brake, SLOWS);
  return false;
}

/** Where it goes through water, and how fast. */
export function fordsOf({ obstacles }: TrailShape): Walk[] {
  const { speed, around } = PHYSICS.byways.ford;
  return obstacles.flatMap((o) => (o.kind === 'ford' ? [{ from: o.from - around, to: o.to + around, speed }] : []));
}

/** The point of the compass that somebody faces, seen from above: x is east and z south. */
export const towards = ({ x, z }: Pick<Vector3, 'x' | 'z'>): Compass => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'south' : 'north');
