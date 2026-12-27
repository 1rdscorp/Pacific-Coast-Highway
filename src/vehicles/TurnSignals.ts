/**
 * The lever for the turn signals and the switch for the hazard lights. The lever goes back by itself after a turn, as in a real car, and hazard lights go over
 * whatever it says: when they are switched off, it counts again. The first flash comes at once.
 */
import { CANCELS, FLASHES } from '../config/signals';
import type { Signal, Vehicle } from './Vehicle';

export type SignalKey = 'signalLeft' | 'signalRight' | 'hazards';
/** What this has to know of a vehicle. */
type Steered = Pick<Vehicle, 'outside' | 'steeringWheel' | 'dash'>;

/** From one flash to the next, seconds. */
const PERIOD = 60 / FLASHES.perMinute;
const DEGREES = 180 / Math.PI;

export class TurnSignals {
  private lever: 'off' | 'left' | 'right' = 'off';
  private hazards = false;
  /** The steering wheel has been turned far enough: when it comes back, the lever does too. */
  private armed = false;
  /** Auto-drive has moved the lever, and not the player. */
  private auto = false;
  /** Seconds since the last flash began. */
  private clock = 0;

  /** What the lamps do now. */
  get shown(): Signal {
    return this.hazards ? 'both' : this.lever;
  }

  /** The driver presses a key. Gives what to tell the player. */
  press(key: SignalKey): string {
    const before = this.shown;
    let says: string;
    if (key === 'hazards') {
      this.hazards = !this.hazards;
      says = this.hazards ? 'Hazard lights on' : 'Hazard lights off';
    } else {
      const side = key === 'signalLeft' ? 'left' : 'right';
      this.lever = this.lever === side ? 'off' : side;
      this.armed = false;
      says = this.lever === 'off' ? 'Turn signal off' : `${side === 'left' ? 'Left' : 'Right'} turn signal on`;
    }
    if (this.shown !== before) this.clock = 0;
    return says;
  }

  /** Auto-drive needs the signal on this side, or none: then it takes back what it has switched on itself. Call it once per frame, before `update`. */
  hold(side: Signal): void {
    if (side !== 'left' && side !== 'right') {
      if (this.auto) this.lever = 'off';
      this.auto = false;
      return;
    }
    if (this.lever !== side && !this.hazards) this.clock = 0;
    this.lever = side;
    this.auto = true;
    this.armed = false; // it goes back when auto-drive is in its lane, and not when the steering wheel does
  }

  /** Call once per frame. While the game stands still `dt` is 0. Tells whether a turn signal has just gone off by itself. */
  update(dt: number, { outside, steeringWheel, dash }: Steered): boolean {
    this.clock = (this.clock + dt) % PERIOD;
    const over = this.isOver(steeringWheel * DEGREES, CANCELS[dash.truck ? 'truck' : 'car']);
    if (over) this.lever = 'off';
    outside.signal = this.shown;
    outside.flash = this.shown !== 'off' && this.clock < PERIOD * FLASHES.lit;
    return over && !this.hazards;
  }

  /** The turn that was signaled has been driven. `turned` is the way of the steering wheel to the right, degrees. */
  private isOver(turned: number, { arms, cancels }: { arms: number; cancels: number }): boolean {
    const way = this.lever === 'left' ? -turned : turned;
    if (this.lever === 'off') this.armed = false;
    else if (way > arms) this.armed = true;
    const over = this.armed && way < cancels;
    if (over) this.armed = false;
    return over;
  }

  /** Another vehicle, or a new drive: nothing is switched on. */
  begin(): void {
    this.lever = 'off';
    this.hazards = this.armed = this.auto = false;
    this.clock = 0;
  }
}
