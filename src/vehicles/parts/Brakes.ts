/** Brakes: from the pedal to a holding torque on every wheel, with anti-lock control. */
import { clamp } from '../../core/math';
import type { Chassis } from './Chassis';
import { isSealed } from './Tyre';

export interface BrakeNumbers {
  /** Braking force of the whole car with the pedal on the floor if the tyres could hold it, in multiples of its weight. */
  strength: number;
  /** Seconds for the pressure to follow the pedal. */
  lag: number;
  /** Holding torque of the parking brake on each wheel that has one, N m. */
  parking: number;
  abs: {
    /** Pressure is let go once a wheel turns this much slower than it rolls, and built up again below the other. On a wet road both come sooner. */
    release: number; apply: number;
    /** Share of the pressure per second. */
    releaseRate: number; applyRate: number;
    /** m/s: slower than this the wheels may lock. */
    offBelow: number;
    /** On loose ground a wheel may turn so many times as much slower than it rolls: what it pushes up in front of it helps to stop. */
    loose?: number;
  };
}

/** What stability control asks for at each wheel: more torque, N m, and the share of the driver's braking that it lets through. */
export interface BrakeHelp { readonly add: readonly number[]; readonly share: readonly number[] }

export class Brakes {
  /** The anti-lock system is working under the driver's foot. */
  active = false;
  /** Without anti-lock control: for measurements, and for a 4x4 whose axle is locked. */
  locks = false;
  /** What water on discs and pads leaves of it, 0 to 1. */
  wet = 1;
  private pressure = 0;
  /** What anti-lock control leaves of the pressure at each wheel, 0 to 1. */
  private readonly left: number[];
  /** For each wheel, which one is at the other end of its axle. */
  private readonly twins: number[];

  constructor(private readonly n: BrakeNumbers, private readonly chassis: Chassis, private readonly weight: number) {
    this.left = chassis.wheels.map(() => 1);
    this.twins = chassis.wheels.map((w) => chassis.wheels.indexOf(w.twin));
  }

  reset(): void {
    this.pressure = 0;
    this.left.fill(1);
    this.active = false;
  }

  /** Once per tick, after the wheels have felt the ground. */
  apply(dt: number, pedal: number, parking: boolean, help: BrakeHelp): void {
    const { n, left, twins } = this;
    const { abs } = n;
    const { wheels } = this.chassis;
    this.pressure += clamp(pedal - this.pressure, -dt / (n.lag * 0.6), dt / n.lag);
    this.active = false;
    wheels.forEach((w, i) => {
      w.brake = this.pressure * this.weight * n.strength * (w.spec.brakeShare ?? 0) * w.spec.radius * this.wet + help.add[i]!;
      const pace = Math.abs(w.vx);
      const slip = pace > 0.1 ? 1 - Math.abs(w.spin * w.rolling) / pace : 0;
      if (w.brake > 0 && pace > abs.offBelow && w.load > 0 && !this.locks) {
        const best = w.water.best * (abs.loose && !isSealed(w.surface) ? abs.loose : 1);
        if (slip > abs.release * best) left[i]! -= abs.releaseRate * dt;
        else if (slip < abs.apply * best && help.share[i] === 1) left[i]! += abs.applyRate * dt;
        left[i] = clamp(left[i]!, 0.02, 1);
        if (left[i]! < 0.97 && pedal > 0.02) this.active = true;
      } else left[i] = 1;
    });
    wheels.forEach((w, i) => {
      // Both wheels of a rear axle get what the one with less grip can take. That keeps the tail in line where one side is loose.
      const least = w.spec.steered ? left[i]! : Math.min(left[i]!, left[twins[i]!]!);
      w.brake *= least * help.share[i]!;
      if (parking && w.spec.parkingBrake) w.brake = Math.max(w.brake, n.parking);
    });
  }
}
