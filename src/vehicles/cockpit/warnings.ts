/** What a display says in words, because it matters more than the miles. */
import type { Dash, Lamp } from '../Vehicle';

export interface Warning {
  words: string;
  /** The same for a place that is too narrow for that, if it can be said in fewer letters. */
  short?: string;
  /** The lamp that says the same. */
  lamp?: Lamp;
  /** Red: act at once. Yellow: take care. */
  urgent: boolean;
}

/** Slower than this nobody is told that the parking brake is on, mph. */
const ROLLING = 3;
/** Share of a full tank at which the fuel counts as low. */
const LOW_FUEL = 0.1;

/** The most important one, or null. */
export function warning(speedMph: number, { selector, lamps, fuel, truck }: Dash): Warning | null {
  if (lamps.lowAir) return { words: 'LOW AIR', lamp: 'lowAir', urgent: true };
  if (lamps.parkingBrake && selector !== 'P' && speedMph > ROLLING) {
    return { words: 'PARKING BRAKE', short: 'PARK BRAKE', lamp: 'parkingBrake', urgent: true };
  }
  if (truck && truck.drum > truck.half) return { words: 'BRAKES TOO HOT', short: 'TOO HOT', lamp: 'hotBrakes', urgent: true };
  if (truck && truck.drum > truck.fades) return { words: 'BRAKES HOT', lamp: 'hotBrakes', urgent: false };
  if (fuel < LOW_FUEL) return { words: 'FUEL LOW', short: 'FUEL', urgent: false };
  return null;
}
