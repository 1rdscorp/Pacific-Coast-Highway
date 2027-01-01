/**
 * Open differentials between a gearbox and its driven wheels: every wheel gets the same torque, whatever its speed. The gears turn
 * with the wheels, so that they, too, have to be brought up to speed.
 */
import { clamp } from '../../core/math';
import type { Chassis } from './Chassis';
import type { FinalDrive } from './Driveline';
import type { Wheel } from './Wheel';

export class Differential implements FinalDrive {
  readonly reduction = 1;
  /** Mean speed of the driven wheels, rad/s, and how easily they are turned: the sum of 1 / heft. */
  mean = 0;
  ease = 0;
  /** How tyres, brakes and ground hold them back. */
  private held = 0;

  constructor(private readonly wheels: Wheel[]) {}

  /** What it takes to turn gears with this inertia, seen from one wheel, at this ratio. */
  own(inertia: number, ratio: number): number {
    return (inertia * ratio * ratio) / this.wheels.length ** 2;
  }

  /** How readily the shaft gives way to a torque between engine and wheels. */
  yields(ratio: number, own: number): number {
    return ((ratio / this.wheels.length) ** 2 * this.ease) / (1 + own * this.ease);
  }

  /** At the start of a small step: how do the wheels turn, and what holds them? */
  feel(h: number, chassis: Chassis): void {
    this.mean = this.ease = this.held = 0;
    for (const w of this.wheels) {
      const drag = chassis.drag(w);
      this.mean += w.spin / this.wheels.length;
      this.ease += 1 / w.heft;
      this.held += (w.pull * w.rolling + clamp((w.spin * w.heft) / h, -drag, drag)) / w.heft; // a brake only stops a wheel
    }
  }

  /** At its end: shares out the torque of the shaft, N m. */
  turn(h: number, chassis: Chassis, shaft: number, own: number): void {
    const share = shaft / this.wheels.length;
    const gathered = (h * (share * this.ease - this.held)) / (1 + own * this.ease);
    for (const w of this.wheels) chassis.turnWheel(w, h, share - (own * gathered) / h);
  }
}
