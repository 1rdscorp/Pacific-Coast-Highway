/**
 * The clock of the swell: how many crests have come by at a place on the map, over deep water. Worked out here, where numbers have digits enough for a long
 * drive.
 */
import { PERIOD, ROUND, SWELL } from './seaSettings';
import { compass } from './waveSpectrum';

/** Way of the swell out at sea, one unit long: east and south. */
export const TOWARDS = compass(SWELL.towards);
/** Crests per metre to the east and to the south. */
export const CRESTS = [TOWARDS[0] / SWELL.length, TOWARDS[1] / SWELL.length] as const;

/** Runs from 0 to ROUND and begins again. No crest changes then: the shaders count them in rounds as well. */
export function crestsBy(seconds: number, x: number, z: number): number {
  const crests = seconds / PERIOD - x * CRESTS[0] - z * CRESTS[1];
  return crests - ROUND * Math.floor(crests / ROUND);
}
