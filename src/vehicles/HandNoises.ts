/** What can be heard of the driver's hands and of the gears: the selector, the parking brake of a car, and a gear of the truck that comes out or goes in. */
import type { Selector } from './parts/Feet';
import type { Noise } from './Vehicle';

/** A gear that comes out makes less noise than the next one that goes in, 0 to 1. */
const GEAR = { out: 0.35, in: 0.8 };

export class HandNoises {
  private selector: Selector = 'P';
  private shifting = false;
  private handbrake = false;

  constructor(private readonly noises: { what: Noise; strength: number }[]) {}

  /** Once per tick. `shifting`: no gear is in, because the next one is on its way. */
  tick(selector: Selector, shifting: boolean, handbrake: boolean): void {
    if (selector !== this.selector) this.add('lever', 1);
    if (shifting !== this.shifting) this.add('gear', shifting ? GEAR.out : GEAR.in);
    if (handbrake !== this.handbrake) this.add(handbrake ? 'parkingBrakeOn' : 'parkingBrakeOff', 1);
    this.put(selector, shifting, handbrake);
  }

  /** The vehicle has been put down somewhere: nobody hears that. */
  put(selector: Selector, shifting = false, handbrake = false): void {
    this.selector = selector;
    this.shifting = shifting;
    this.handbrake = handbrake;
  }

  private add(what: Noise, strength: number): void {
    this.noises.push({ what, strength });
  }
}
