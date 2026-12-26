/**
 * From the driver's hands to the front wheels.
 *
 * A key is either down or up, so the game has to play the hands: they turn the wheel at a human pace, and full steering
 * means "as sharply as this car can corner at this speed", not the end stop. When the car slides, that range moves along
 * with the way the front wheels travel, so that steering into the slide works as it does in life. On a wet road the hands ask for less, because it holds less;
 * but they do not see a puddle coming. The stick of a gamepad is the same, only that it can ask for any part of that, and the hands are quicker. A real steering
 * wheel simply is where it is.
 */
import { PHYSICS } from '../../config/physics';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { DriveInput } from '../../input/Input';
import type { Chassis } from './Chassis';
import type { TyreNumbers } from './Tyre';

/** Seconds, for parking and at 30 m/s. */
interface Pace { slow: number; fast: number }

export interface SteeringNumbers {
  /** Largest angle of the front wheels, radians, and how much more the inner one turns: 1 is geometrically perfect. */
  maxAngle: number;
  ackermann: number;
  /** Radians the front wheels give way for every newton of sideways force on the axle. */
  compliance: number;
  /** Fastest the front wheels can be turned, rad/s. */
  wheelRate: number;
  /** Share of the tyres' grip that full steering with the keys asks for, and the same backwards. */
  corneringLimit: number;
  /**
   * A key that is held goes on asking for more: once the hands are this far over, 0 to 1, up to the share `limit` within so many seconds.
   * That fades in between these speeds, m/s. A stick has to be held nearer to its end for that: `fromStick`.
   */
  insists?: { from: number; fromStick: number; limit: number; seconds: number; between: [number, number] };
  reversingLimit: number;
  /** With keys or a stick: the front tyres never point further than this from where they are going, in multiples of their best slip angle. */
  slipLimit: number;
  /** That fades in between these speeds, m/s. */
  slipLimitBetween: [number, number];
  /** From straight ahead to full steering while a key is held, and back after letting go. */
  turnTime: Pace;
  returnTime: Pace;
  /** The same with a stick. */
  stick: { turnTime: Pace; returnTime: Pace };
  /** How much of it the hands go along with when the player wants them quicker than that with keys, 0 to 1. */
  hurries: number;
}

/** When somebody takes over with a real steering wheel, the vehicle's goes over to where that one is within so many seconds. */
const HAND_OVER = 0.5;

export class Steering {
  /** -1 full left to 1 full right: where the hands are. */
  hands = 0;
  /** Mean angle of the front wheels, radians to the left. */
  angle = 0;
  /** What a wet road leaves of the grip under the front wheels, and of the slip at which they hold best, compared with a dry one. */
  private damp = 1;
  private best = 1;
  /** How far a key that is held has got beyond full steering, 0 to 1. */
  private more = 0;
  /** What has steered last, how far the vehicle's steering wheel was from the real one when that took over, radians, and how much of that is left. */
  private last: DriveInput['steering'] | null = null;
  private gap = 0;
  private left = 0;

  /** `understeer` is the extra steering a bend needs, radians per m/s^2 of sideways pull. */
  constructor(
    private readonly n: SteeringNumbers, private readonly wheelbase: number, private readonly axleAhead: number, private readonly track: number,
    private readonly understeer: number, private readonly tyres: Pick<TyreNumbers, 'grip' | 'peakAngle'>,
  ) {}

  /** Angle of the front wheels with full steering at a speed forwards, radians. Backwards, a car that runs wide turns in instead. */
  full(speed: number): number {
    const { maxAngle } = this.n;
    const { insists, corneringLimit, reversingLimit } = this.n;
    const forwards = insists ? lerp(corneringLimit, insists.limit, this.more * smoothstep(...insists.between, speed)) : corneringLimit;
    const limit = (speed < 0 ? reversingLimit : forwards) * this.damp * this.tyres.grip.across * PHYSICS.world.gravity;
    return Math.min(maxAngle, Math.atan((this.wheelbase * limit) / Math.max(speed * speed, 1)) + Math.sign(speed) * this.understeer * limit);
  }

  /** Curvature (1 / radius, positive to the left) of the bend that an angle of the front wheels leads to at a speed. */
  curvature(angle: number, speed: number): number {
    return Math.tan(angle) / (this.wheelbase + this.understeer * speed * speed);
  }

  /** Position of a real steering wheel, -1 to 1, for a path of this curvature with this pull of the tyres (positive to the right). */
  handsFor(curvature: number, pull: number): number {
    return clamp((Math.atan(curvature * this.wheelbase) + this.understeer * pull) / this.n.maxAngle, -1, 1);
  }

  reset(): void {
    this.hands = this.angle = this.more = this.gap = this.left = 0;
    this.damp = this.best = 1;
    this.last = null;
  }

  /** Once per tick. `steer` is -1 (left) to 1 (right): of what makes sense at this speed, or, with a real wheel, of the full lock. */
  move(dt: number, { steer: wanted, steering = 'keys', quick }: Pick<DriveInput, 'steer' | 'steering' | 'quick'>, chassis: Chassis): void {
    const { n } = this;
    const [one, other] = chassis.wheels as [typeof chassis.wheels[0], typeof chassis.wheels[0]];
    this.damp = (one!.water.damp + other!.water.damp) / 2;
    this.best = (one!.water.best + other!.water.best) / 2;
    if (steering === 'wheel' || steering === 'auto') {
      this.hands = clamp(-this.angle / this.full(chassis.forward), -1, 1); // where hands on the keys would take over
      const angle = -wanted * n.maxAngle;
      if (steering === 'wheel' && this.last && this.last !== 'wheel') { // it lies where it lies: without this the vehicle would jerk
        this.gap = this.angle - angle;
        this.left = 1;
      }
      this.left = steering === 'wheel' ? Math.max(0, this.left - dt / HAND_OVER) : 0;
      this.last = steering;
      this.turn(dt, angle + this.gap * this.left, chassis);
      return;
    }
    this.last = steering;
    const speed = Math.abs(chassis.forward);
    const fast = clamp(speed / 30, 0, 1);
    const returning = Math.abs(wanted) < Math.abs(this.hands) || wanted * this.hands < 0;
    const pace = steering === 'stick' ? n.stick : n;
    const time = returning ? pace.returnTime : pace.turnTime;
    const step = (dt * (steering === 'keys' && quick ? hurry(quick.hands, n.hurries) : 1)) / lerp(time.slow, time.fast, fast);
    this.hands += clamp(wanted - this.hands, -step, step);
    if (n.insists) this.more = clamp(this.more + (this.hands * wanted >= n.insists[steering === 'stick' ? 'fromStick' : 'from'] ? dt / n.insists.seconds : -4 * step), 0, 1);

    let angle = -this.hands * this.full(chassis.forward);
    if (chassis.forward > n.slipLimitBetween[0]) {
      const heading = Math.atan2(chassis.leftward + chassis.yawRate * this.axleAhead, chassis.forward);
      const room = lerp(1.2, this.tyres.peakAngle * n.slipLimit * this.best, smoothstep(...n.slipLimitBetween, speed));
      angle = clamp(angle, heading - room, heading + room);
    }
    this.turn(dt, clamp(angle, -n.maxAngle, n.maxAngle), chassis);
  }

  private turn(dt: number, angle: number, chassis: Chassis): void {
    const { n } = this;
    this.angle += clamp(angle - this.angle, -n.wheelRate * dt, n.wheelRate * dt);

    // the wheel on the inside of the bend runs on a smaller circle; and rubber bushes let both give way a little
    const [left, right] = chassis.wheels as [typeof chassis.wheels[0], typeof chassis.wheels[0]];
    const bend = Math.tan(this.angle) / this.wheelbase;
    const give = n.compliance * (left!.fy + right!.fy);
    const turned = (side: number) => lerp(this.angle, Math.atan((this.wheelbase * bend) / (1 - (side * bend * this.track) / 2)), n.ackermann) - give;
    left!.steer = turned(1);
    right!.steer = turned(-1);
  }
}

/** How quick hands are that have been asked to be `quick` times as quick as usual, if they go along with only so much of it. */
const hurry = (quick: number, along: number): number => (quick > 1 ? 1 + (quick - 1) * along : quick);
