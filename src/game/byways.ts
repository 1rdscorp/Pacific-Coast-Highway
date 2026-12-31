/** What the game has to say and to know about the smaller roads: where a drive on one begins, and its name. */
import type { Vector3 } from 'three';
import { METRES_PER_MILE } from '../core/math';
import type { Byway } from '../map/Byway';
import type { Compass } from '../map/types';

/** Where one sets out on it: from the highway, and at the other end if it comes back there and one wants to go the other way. */
export const beginningOf = (byway: Byway, direction: 1 | -1): [s: number, direction: 1 | -1, d: undefined, byway: Byway] => (
  direction < 0 && byway.returns ? [byway.length, -1, undefined, byway] : [0, 1, undefined, byway]);

/** What a player is told who has turned into it. */
export function introduce({ name, length, kind, returns }: Byway, truck: boolean): string {
  const miles = length / METRES_PER_MILE;
  const long = miles < 0.2 ? '' : `, ${miles.toFixed(1)} miles${kind === 'dirt' ? ' of dirt road' : ''}`;
  return `${name}${long}${returns ? ', back to the highway' : ', a dead end with room to turn around'}${truck ? '. It is tight for a long trailer' : ''}`;
}

/** The point of the compass that somebody faces, seen from above: x is east and z south. */
export const towards = ({ x, z }: Pick<Vector3, 'x' | 'z'>): Compass => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'south' : 'north');
