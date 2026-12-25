/** Traction control: when driven wheels spin, it brakes them at once and holds the engine back until they grip. */
import type { Wheel } from './Wheel';

export interface TractionNumbers {
  /** Driven wheels may turn this much faster than they roll, and by this many m/s in any case. */
  slip: number; speed: number;
  /** Brake torque for every m/s beyond that, N m: this works at once. */
  brake: number;
  /** Share of the engine's torque taken away per second for every m/s, at most, and given back per second. */
  cut: number; most: number; giveBack: number;
}

export class TractionControl {
  /** Share of its torque the engine may give. */
  engine = 1;

  constructor(private readonly n: TractionNumbers, /** Most it brakes one wheel with, N m. */ private readonly hardest: number) {}

  reset(): void {
    this.engine = 1;
  }

  /** Once per tick. Adds what it asks of the brakes to `add`, and returns how much too fast the worst wheel spins, m/s. */
  watch(dt: number, wheels: readonly Wheel[], pulling: boolean, add: number[]): number {
    const { n } = this;
    let excess = 0;
    if (pulling) wheels.forEach((w, i) => {
      if (!w.spec.driven || !w.touching) return;
      const faster = (w.spin * w.rolling - w.vx) * Math.sign(w.spin) - Math.max(n.speed, Math.abs(w.vx) * n.slip);
      if (faster <= 0) return;
      excess = Math.max(excess, faster);
      add[i]! += Math.min(this.hardest, faster * n.brake);
    });
    if (excess > 0) this.engine = Math.max(0.1, this.engine - Math.min(excess * n.cut, n.most) * dt);
    else this.engine = Math.min(1, this.engine + n.giveBack * dt);
    return excess;
  }
}
