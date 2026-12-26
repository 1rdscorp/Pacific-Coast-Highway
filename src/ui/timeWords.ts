/** The time as people say it: "7:58 PM", and what they call that part of the day. */
import { sunTimes, type Spot } from '../conditions/sunPath';

const DAY = 24 * 60; // minutes

export function clockTime(hours: number): string {
  const minutes = Math.round(hours * 60) % DAY;
  return `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${minutes < DAY / 2 ? 'AM' : 'PM'}`;
}

/** It is night while the sun is more than 12 degrees below the horizon: then nothing is left of its glow. */
const NIGHT = (-12 * Math.PI) / 180;

/** The parts of the day at one place on earth. */
export class DayParts {
  /** When the sun comes up and goes down, hours. */
  readonly sun: { readonly rise: number; readonly set: number };
  /** Until when each part lasts, hours. */
  private readonly parts: readonly (readonly [until: number, name: string])[];

  constructor(spot: Spot) {
    const { rise, set } = (this.sun = sunTimes(spot));
    const night = sunTimes(spot, NIGHT);
    this.parts = [
      [0.2, 'Midnight'], [night.rise, 'Night'], [rise - 0.1, 'Dawn'], [rise + 0.7, 'Sunrise'], [11.8, 'Morning'], [12.2, 'Noon'],
      [Math.min(17.5, set - 2), 'Afternoon'], [set - 0.7, 'Evening'], [set + 0.1, 'Sunset'], [night.set, 'Dusk'], [23.8, 'Night'], [24, 'Midnight'],
    ];
  }

  /** "Afternoon" */
  at(hours: number): string {
    return this.parts.find(([until]) => hours < until)![1];
  }
}
