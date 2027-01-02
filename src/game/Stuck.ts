/** Notices when a vehicle does not get any further on a trail, so that the player is told what helps before he looks for it himself. */

/** It has not got any further as long as it stays within so many metres, while the driver has been trying for so many seconds. */
const SAME = 1;
const TRIES = 6;
/** Trying is: the pedal further down than this, or wheels that turn on the spot faster than this, m/s. */
const PEDAL = 0.25;
const SPINS = 1;
/** Lying on its side or roof, and standing beside the trail, for so many seconds. */
const LIES = 1.5;
const BESIDE = 4;
/** What has been said stays until it has got so far, metres: or it would go out at the first jolt. */
const FREE = 3;

export type Trouble = 'upset' | 'beside' | 'stuck';

export class Stuck {
  why: Trouble | null = null;
  private x = NaN;
  private z = NaN;
  private tries = 0;
  private lies = 0;
  private beside = 0;

  /** The vehicle has been put down somewhere. */
  begin(): void {
    this.why = null;
    this.x = this.z = NaN;
    this.tries = this.lies = this.beside = 0;
  }

  /** The driver has switched something that may help, and has to find out whether it does. */
  tryAgain(): void {
    this.tries = 0;
    if (this.why === 'stuck') this.why = null;
  }

  /** A few times a second. `spins`: how fast its tires slide over the ground; `held`: the parking brake is on, or the winch works. */
  update(dt: number, { x, z, throttle, spins, speed, upset, held, offTrail }: { x: number; z: number; throttle: number; spins: number; speed: number; upset: boolean; held: boolean; offTrail: boolean }): void {
    const moved = Math.hypot(x - this.x, z - this.z);
    if (!(moved < (this.why === 'stuck' ? FREE : SAME))) { // also at first, when it is not a number
      [this.x, this.z] = [x, z];
      this.tries = 0;
      if (this.why === 'stuck') this.why = null;
    }
    this.tries = held ? 0 : throttle > PEDAL || spins > SPINS ? this.tries + dt : this.tries;
    this.lies = upset ? this.lies + dt : 0;
    this.beside = offTrail && Math.abs(speed) < 0.5 ? this.beside + dt : 0;
    if (this.lies > LIES) this.why = 'upset';
    else if (this.beside > BESIDE) this.why = 'beside';
    else if (this.tries > TRIES) this.why = 'stuck';
    else if (this.why !== 'stuck') this.why = null;
  }
}
