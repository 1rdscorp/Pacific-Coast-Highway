/** What a display says in words, because it matters more than the miles. */
import type { Dash } from '../Vehicle';

export interface Warning { words: string; /** Red: act at once. Yellow: take care. */ urgent: boolean }

/** Slower than this nobody is told that the parking brake is on, mph. */
const ROLLING = 3;
/** Share of a full tank at which the fuel counts as low. */
const LOW_FUEL = 0.1;

/** The most important one, or null. */
export function warning(speedMph: number, { selector, lamps, fuel, truck }: Dash): Warning | null {
  if (lamps.lowAir) return { words: 'LOW AIR', urgent: true };
  if (lamps.parkingBrake && selector !== 'P' && speedMph > ROLLING) return { words: 'PARKING BRAKE', urgent: true };
  if (truck && truck.drum > truck.half) return { words: 'BRAKES TOO HOT', urgent: true };
  if (truck && truck.drum > truck.fades) return { words: 'BRAKES HOT', urgent: false };
  if (fuel < LOW_FUEL) return { words: 'FUEL LOW', urgent: false };
  return null;
}
