/**
 * When the wipers are where. They begin at rest at the foot of the windshield, a crank swings them up and back, and they never stop anywhere else: a wipe that has
 * begun is finished, also when they are switched off.
 */
import type { WiperSettings } from '../config/wipers';
import { damp } from '../core/math';
import type { Outside } from './Vehicle';

/** Seconds in which the motor gets half way to another speed. */
const MOTOR = 0.15;

export class WiperMotion {
  /** Share of the present wipe that is done, 0 to 1. 0 is at rest. */
  private done = 0;
  /** Wipes per second. */
  private rate = 0;
  /** Seconds since the last wipe began. */
  private since = Infinity;

  constructor(private readonly settings: WiperSettings) {}

  /** How far up they are: 0 at rest, 1 at the far end. */
  get share(): number {
    return 0.5 - 0.5 * Math.cos(2 * Math.PI * this.done);
  }

  update(dt: number, speed: Outside['wipers']): void {
    const { slow, fast, pause } = this.settings;
    this.since += dt;
    if (!this.done) { // at rest
      if (!speed || (speed === 1 && this.since < pause)) return;
      this.since = 0;
      this.rate = 1 / (speed === 3 ? fast : slow);
    } else if (speed) this.rate += (1 / (speed === 3 ? fast : slow) - this.rate) * damp(MOTOR, dt);
    const done = this.done + this.rate * dt;
    if (done < 1) this.done = done;
    else if (speed > 1) { // straight on with the next one
      this.done = done % 1;
      this.since = this.done / this.rate;
    } else this.done = 0;
  }
}
