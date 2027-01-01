/**
 * Stability control. Compares how the car turns with what the steering asks for, and pulls it straight by braking a single
 * wheel: the outer front one when the tail comes round, the inner rear one when the nose runs wide. Traction control belongs to it.
 */
import { PHYSICS } from '../../config/physics';
import { clamp, damp } from '../../core/math';
import type { BrakeHelp } from './Brakes';
import type { Chassis } from './Chassis';
import { TractionControl, type TractionNumbers } from './TractionControl';

export interface StabilityNumbers {
  /**
   * Error in turning speed that it puts up with: rad/s, or at low speed as much as makes this sideways pull, m/s^2; plus a share of
   * what was asked for.
   */
  tolerance: number;
  tolerancePull: number;
  toleranceShare: number;
  /** It never expects more than this share of what the tyres can do on the road at hand. */
  possible: number;
  /** Angle between where the car points and where it goes that it puts up with, radians. */
  drift: number;
  /** Brake torque on one wheel for each rad/s beyond that, and at most, N m: when the tail comes round, and when the nose runs wide. */
  tail: { gain: number; most: number };
  nose: { gain: number; most: number };
  /** While the driver brakes and the tail comes round, it takes away this share of the braking of the other front wheel per rad/s, but leaves at least that. */
  letGo: { gain: number; least: number };
  /** m/s: slower than this it stays out of it. */
  above: number;
  /** It expects the car to answer the steering with this half-life, seconds. */
  answer: number;
  traction: TractionNumbers;
}

/** The lamp stays on for this long after it has worked, seconds. */
const LIT = 0.4;

export class StabilityControl {
  /** Switched off by the driver. */
  off = false;
  /** The low range of a 4x4 is in: then neither part of it is of any use. */
  rests = false;
  /** All four wheels pull at a slow pace: then wheels that spin are left to CrawlTraction.ts, which does not take the engine back. */
  crawls = false;
  /** Working right now. */
  active = false;
  /** What it asks of the brakes at each wheel. */
  readonly help: BrakeHelp;
  private readonly add: number[];
  private readonly share: number[];
  /** Which wheels are at the corners of the car: left and right. */
  private readonly front: [number, number];
  private readonly rear: [number, number];
  private lit = 0;
  /** The turning speed asked for, as late as any car answers its steering. */
  private expected = 0;
  private readonly traction: TractionControl;

  constructor(private readonly n: StabilityNumbers, private readonly chassis: Chassis) {
    const { wheels } = chassis;
    this.add = wheels.map(() => 0);
    this.share = wheels.map(() => 1);
    this.help = { add: this.add, share: this.share };
    this.traction = new TractionControl(n.traction, n.tail.most);
    const corner = (end: 1 | -1, side: 1 | -1): number => {
      const far = Math.max(...wheels.map((w) => w.spec.z * end));
      return wheels.findIndex((w) => w.spec.z * end === far && w.spec.x * side > 0);
    };
    this.front = [corner(1, 1), corner(1, -1)];
    this.rear = [corner(-1, 1), corner(-1, -1)];
  }

  /** Share of its torque the engine may give. */
  get engine(): number {
    return this.traction.engine;
  }

  reset(): void {
    this.traction.reset();
    this.active = false;
    this.add.fill(0);
    this.share.fill(1);
    this.lit = this.expected = 0;
  }

  /**
   * Once per tick. `asked` is the turning speed to the left that the steering asks for, rad/s; `grip` the friction coefficient of
   * these tyres on this road. A driven wheel can only spin while the driver is `pulling`, with a foot on the throttle: when a brake
   * is let go, the tyre springs back and turns the wheel faster than it rolls for an instant.
   */
  watch(dt: number, asked: number, grip: number, braking: boolean, pulling: boolean): void {
    const { n, chassis, add, share } = this;
    const { forward, leftward, yawRate, wheels } = chassis;
    add.fill(0);
    share.fill(1);
    this.lit = Math.max(0, this.lit - dt);
    this.expected += (asked - this.expected) * damp(n.answer, dt);
    if (this.off || this.rests) {
      this.traction.reset();
      this.active = false;
      return;
    }
    if (forward > n.above && chassis.wheelsDown > wheels.length / 2) {
      const possible = (n.possible * grip * PHYSICS.world.gravity) / forward;
      const goal = clamp(this.expected, -possible, possible);
      const way = Math.sign(Math.abs(yawRate) > 0.05 ? yawRate : goal);
      const drift = Math.atan2(leftward, forward) * way; // negative when the nose points into the bend, the tail hangs out
      const over = (yawRate - goal) * way + Math.max(0, -drift - n.drift) * 2;
      const slack = Math.max(n.tolerance, n.tolerancePull / forward) + n.toleranceShare * Math.abs(goal);
      const beyond = Math.abs(over) - slack;
      const [inner, outer] = way > 0 ? [0, 1] : [1, 0];
      if (beyond > 0 && over > 0) {
        add[this.front[outer]!] = Math.min(n.tail.most, beyond * n.tail.gain);
        // under full braking that wheel has nothing left to give: let go of the one on the other side instead
        if (braking) share[this.front[inner]!] = clamp(1 - beyond * n.letGo.gain, n.letGo.least, 1);
      } else if (beyond > 0 && Math.abs(goal) > 0.1) add[this.rear[inner]!] = Math.min(n.nose.most, beyond * n.nose.gain);
      if (beyond > 0) this.lit = LIT;
    }

    const excess = this.traction.watch(dt, wheels, pulling && !braking && !this.crawls, add);
    if (excess > 0.3) this.lit = LIT;
    this.active = this.lit > 0;
  }
}
