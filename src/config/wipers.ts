/**
 * How fast the windshield wipers go, and when. They go by the water that hits the windshield, as with the rain sensor of a real car: now and then where that is
 * little, all the time where it is more, and fast where it is much. The same rain gives the car three times as much water at 55 mph as standing, and the truck
 * ten times, because its glass stands steeper. By law (FMVSS 104) the fast speed is at least 45 wipes a minute, and the slow one at least 15 less.
 */
export interface WiperSettings {
  /** Seconds for one wipe, there and back, at the slow and at the fast speed. A single wipe takes as long as a slow one. */
  slow: number;
  fast: number;
  /** Seconds from the beginning of one single wipe to the next. */
  pause: number;
  /** Water on the glass, millimeters per hour, from which on they wipe all the time, and fast. */
  water: { steady: number; hard: number };
  /** Degrees by which the blades turn, if the windshield has room for that. */
  turn: number;
}

export const WIPERS = {
  /** 45 and 65 wipes a minute. In the rain of the game (6 mm per hour) they wipe all the time from 12 mph on, and fast from 51 mph on. */
  car: { slow: 1.33, fast: 0.92, pause: 5, water: { steady: 8, hard: 17.5 }, turn: 98 },
  /** 40 and 65 wipes a minute. All the time from 12 mph on, and fast from 50 mph on. */
  truck: { slow: 1.5, fast: 0.92, pause: 6, water: { steady: 8, hard: 26 }, turn: 90 },
} satisfies Record<string, WiperSettings>;
