/**
 * Traction control for crawling: with open differentials a wheel in the air or on ice takes all the turning away from the one that still grips. This brakes the one that spins, by itself. The differential
 * then hands as much torque as the brake holds to the other side, and no throttle is taken back. It is not as sure as a lock: the wheel has to spin first, and the brake eats power.
 */
import { clamp } from '../../core/math';
import type { Wheel } from './Wheel';

export interface CrawlTractionNumbers {
  /** A driven wheel may turn this much faster than the vehicle moves, m/s, and by this share of its speed. */
  speed: number;
  share: number;
  /** How quickly the brake of a wheel comes on and goes off again, N m per second, and the most, N m. */
  rises: number;
  falls: number;
  most: number;
  /** Faster than this it leaves the work to the traction control for roads, m/s. */
  below: number;
}

export class CrawlTraction {
  /** Brake torque on each wheel, N m. */
  readonly torque: number[];

  constructor(private readonly n: CrawlTractionNumbers, private readonly wheels: readonly Wheel[]) {
    this.torque = wheels.map(() => 0);
  }

  reset(): void {
    this.torque.fill(0);
  }

  /** Once per tick, before the brakes. `speed` is that of the vehicle, forwards, m/s. Adds what it asks of the brakes to `add`. Returns whether it works. */
  watch(dt: number, speed: number, pulling: boolean, add: number[]): boolean {
    const { n, torque, wheels } = this;
    const on = pulling && Math.abs(speed) < n.below;
    let works = false;
    wheels.forEach((w, i) => {
      const faster = Math.abs(w.spin) * w.spec.radius - Math.abs(speed) * (1 + n.share) - n.speed;
      torque[i] = clamp(torque[i]! + (on && faster > 0 ? n.rises : -n.falls) * dt, 0, n.most);
      add[i]! += torque[i]!;
      works ||= torque[i]! > 0;
    });
    return works;
  }
}
