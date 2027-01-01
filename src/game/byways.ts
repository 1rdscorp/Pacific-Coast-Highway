/** What the game has to say and to know about the smaller roads: where a drive on one begins, and its name. */
import type { Vector3 } from 'three';
import { METRES_PER_MILE } from '../core/math';
import type { Byway } from '../map/Byway';
import type { Compass, Difficulty } from '../map/types';
import type { VehicleKind } from '../vehicles/Vehicle';

/** Where one sets out on it: from the highway, and at the other end if it comes back there and one wants to go the other way. */
export const beginningOf = (byway: Byway, direction: 1 | -1): [s: number, direction: 1 | -1, d: undefined, byway: Byway] => (
  direction < 0 && byway.returns ? [byway.length, -1, undefined, byway] : [0, 1, undefined, byway]);

/** How difficult a trail is, for somebody who sits in such a vehicle. */
const TRAILS: Record<Difficulty, string> = { easy: 'an easy trail', medium: 'a trail of medium difficulty', difficult: 'a difficult trail' };
const FOR: Record<VehicleKind, string> = { '4x4': '', car: '. Only a 4x4 gets through', truck: '. Only a 4x4 gets through' };

/** What a player is told who has turned into it. */
export function introduce({ name, length, kind, returns, level }: Byway, vehicle: VehicleKind): string {
  const miles = length / METRES_PER_MILE;
  if (level) return `${name}: ${TRAILS[level]}, ${miles.toFixed(1)} miles${FOR[vehicle]}`;
  const long = miles < 0.2 ? '' : `, ${miles.toFixed(1)} miles${kind === 'dirt' ? ' of dirt road' : ''}`;
  return `${name}${long}${returns ? ', back to the highway' : ', a dead end with room to turn around'}${vehicle === 'truck' ? '. It is tight for a long trailer' : ''}`;
}

/** The point of the compass that somebody faces, seen from above: x is east and z south. */
export const towards = ({ x, z }: Pick<Vector3, 'x' | 'z'>): Compass => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'south' : 'north');
