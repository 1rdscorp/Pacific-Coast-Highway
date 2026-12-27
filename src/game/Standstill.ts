/**
 * What to make of it when the player stands still. Behind somebody who stands as well one waits; but when for a while nobody there gets any further, the road is blocked, and the player is told what helps.
 * Auto-drive waits as long as that takes. Anywhere else something is wrong with it, and it gives up, as it does when the vehicle lies on its side or roof.
 */
import type { Ahead } from '../traffic/types';

/** Slower than this one stands, m/s. */
const STANDS = 0.3;
/** Auto-drive gives up after so many seconds, or so soon when the vehicle has turned over, and the road is called blocked after so many. */
const GIVES_UP = 4;
const TURNED_OVER = 1;
const BLOCKED = 30;
/** Whoever is still within so many metres of the same place has not got any further. */
const SAME = 1;
/** What is further ahead than this is no reason to stand here, metres. */
export const NEAR = 25;

export class Standstill {
  private alone = 0;
  private lies = 0;
  private waits = 0;
  /** How far away the one ahead has been all this time, metres. */
  private gap = 0;

  begin(): void {
    this.alone = this.lies = this.waits = 0;
  }

  /** Once per frame. `ahead`: who or what is next in the player's lane; `auto`: auto-drive is on; `upset`: the vehicle lies on its side or roof. */
  update(dt: number, speed: number, ahead: Ahead | null, auto: boolean, upset = false): void {
    this.lies = auto && upset ? this.lies + dt : 0;
    const stands = Math.abs(speed) < STANDS;
    this.alone = auto && stands && !ahead ? this.alone + dt : 0;
    if (!stands || !ahead || ahead.gap >= NEAR) {
      this.waits = 0;
      return;
    }
    const waits = Math.abs(ahead.speed) < STANDS;
    // whoever drives around the player and comes back into the lane is nearer for a moment, and changes nothing
    if (ahead.gap > this.gap + SAME || (waits && ahead.gap < this.gap - SAME)) {
      this.gap = ahead.gap;
      this.waits = 0;
    }
    if (waits) this.waits += dt;
  }

  get givesUp(): boolean {
    return this.alone > GIVES_UP || this.lies > TURNED_OVER;
  }

  get blocked(): boolean {
    return this.waits > BLOCKED;
  }
}
