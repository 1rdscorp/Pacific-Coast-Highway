/** Chance as traffic needs it: numbers around a mean, and choices with shares. The same seed gives the same people, in the same order. */
import type { Spread } from '../config/traffic';
import { clamp, random } from '../core/math';

/** Nobody is further from the mean than so many times the spread. */
const FAR = 2;

export class Chance {
  /** From 0 up to 1. */
  readonly next: () => number;

  constructor(seed: number) {
    this.next = random(seed);
  }

  /** Around 0, with a standard deviation of 1. */
  normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next());
  }

  around([mean, spread]: Spread): number {
    return mean + spread * clamp(this.normal(), -FAR, FAR);
  }

  between([from, to]: readonly [number, number]): number {
    return from + (to - from) * this.next();
  }

  /** One of these, each as often as its share says. */
  pick<T>(shares: readonly (readonly [T, number])[]): T {
    let left = this.next() * shares.reduce((sum, [, share]) => sum + share, 0);
    for (const [one, share] of shares) if ((left -= share) < 0) return one;
    return shares[0]![0];
  }

  /**
   * One step of a slow wave: a random walk that always comes home to 0, with a standard deviation of 1, and forgets where it was within `seconds`. Speeds, gaps and the place in the lane
   * wander like that.
   */
  wander(wave: number, dt: number, seconds: number): number {
    const forgets = Math.max(seconds, dt); // it cannot do that sooner than in one step
    return wave - (wave * dt) / forgets + Math.sqrt((2 * dt) / forgets) * this.normal();
  }
}
