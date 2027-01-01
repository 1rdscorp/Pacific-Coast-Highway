/** Turns numbers from the game into the words and figures people read on American roads. */
import { M_TO_FT } from '../core/math';
import type { Compass, Landmark } from '../map/types';
import { isTruck, type VehicleId } from '../vehicles/catalog';

const WORDS: Partial<Record<VehicleId, string>> = { suv: 'SUV', open4x4: 'open 4x4' };

const FEET_PER_MILE = 5280;

/** "12 mi", "1.2 mi", and in feet when close, as on real signs. */
export function distance(miles: number): string {
  if (miles >= 9.95) return `${Math.round(miles)} mi`;
  if (miles >= 0.2) return `${miles.toFixed(1)} mi`;
  return `${Math.max(1, Math.round((miles * FEET_PER_MILE) / 100)) * 100} ft`;
}

export const feet = (metres: number): string => `${Math.round(metres * M_TO_FT).toLocaleString('en-US')} ft`;

/** Caltrans numbers every state highway in miles from the south end of each county. */
export const postmile = (value: number): string => value.toFixed(1);

const BACK: Record<Compass, Compass> = { south: 'north', north: 'south', east: 'west', west: 'east' };
/** Which way traffic is headed on a route that runs `along`: +1 is from its start to its end, -1 coming back. */
export const course = (along: Compass, direction: 1 | -1): Compass => (direction > 0 ? along : BACK[along]);
/** "Southbound" and so on. */
export const bound = (c: Compass): string => `${c[0]!.toUpperCase()}${c.slice(1)}bound`;

export function nearestLandmark(landmarks: Landmark[], s: number): Landmark {
  return landmarks.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
}

/** Where a drive to a landmark begins: some way before it, whichever way you are heading. */
export const approach = (l: Landmark, direction: 1 | -1): number => (direction > 0 ? l.start : 2 * l.s - l.start);

/** "car", "supercar" or "truck", for sentences. */
export const vehicleWord = (vehicle: VehicleId): string => (isTruck(vehicle) ? 'truck' : WORDS[vehicle] ?? vehicle);
