/**
 * Traction control for crawling: with open differentials a wheel in the air or on ice takes all the turning away from the one that still grips. This brakes the one that spins, by itself. The
 * differential then hands as much torque as the brake holds to the other side. It is not as sure as a lock: the wheel has to spin first, and the brake eats power.
 *
 * It also takes the engine back while a wheel runs away, as in any car, and gives it again bit by bit. So nobody can roar across deep holes on open axles, his wheels spinning. Once an axle is locked the
 * engine is left to the driver.
 */
import { clamp } from '../../core/math';
import type { Wheel } from './Wheel';

export interface CrawlTractionNumbers {
  /** A driven wheel may turn this much faster than the vehicle moves, m/s, and by this share of its speed. */
  speed: number;
  share: number;
  /** How quickly the brake of a wheel comes on and goes off again, N m per second. */
  rises: number;
  falls: number;
  /** While no axle is locked: the share of the engine's torque taken away per second for every m/s that a wheel is faster still, what it always leaves, and the share given back per second. */
  cut: number;
  least: number;
  givesBack: number;
  /** Faster than this it leaves the work to the traction control for roads, m/s. */
  below: number;
}

export class CrawlTraction {
  /** Brake torque on each wheel, N m. */
  readonly torque: number[];
  /** Share of its torque the engine may give. */
  engine = 1;

  /** `most`: how hard it holds one wheel, N m. */
  constructor(private readonly n: CrawlTractionNumbers, private readonly wheels: readonly Wheel[], private readonly most: number) {
    this.torque = wheels.map(() => 0);
  }

  reset(): void {
    this.torque.fill(0);
    this.engine = 1;
  }

  /** Once per tick, before the brakes. `speed` is that of the vehicle, forwards, m/s. `locked`: an axle is. Adds what it asks of the brakes to `add`. */
  watch(dt: number, speed: number, pulling: boolean, locked: boolean, add: number[]): void {
    const { n, torque, wheels, most } = this;
    const on = pulling && Math.abs(speed) < n.below;
    let fastest = 0;
    wheels.forEach((w, i) => {
      const faster = Math.abs(w.spin) * w.spec.radius - Math.abs(speed) * (1 + n.share) - n.speed;
      torque[i] = clamp(torque[i]! + (on && faster > 0 ? n.rises : -n.falls) * dt, 0, most);
      add[i]! += torque[i]!;
      fastest = Math.max(fastest, faster);
    });
    this.engine = locked || !on ? 1 : clamp(this.engine + (fastest > 0 ? -n.cut * fastest : n.givesBack) * dt, n.least, 1);
  }
}
