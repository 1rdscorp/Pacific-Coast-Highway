/** The engine: how hard it turns at every speed and pedal position, and how it idles, brakes and hits its limiter. */
import { clamp, damp, lerp } from '../../core/math';

export interface EngineNumbers {
  /** Full-throttle torque: [rpm, N m] pairs. */
  torque: [number, number][];
  /** Torque it takes to turn it with the throttle closed: [rpm, N m] pairs. This is engine braking. */
  drag: [number, number][];
  inertia: number;
  idleRpm: number;
  redline: number;
  /** Fuel is cut above this, and comes back `limiterBand` rpm lower. */
  limitRpm: number;
  limiterBand: number;
  /** Half-life of its answer to the pedal, seconds. */
  response: number;
  /** [how far the pedal is down, share of the full torque it asks for], both 0 to 1. */
  pedal: [number, number][];
}

export const RPM = 60 / (2 * Math.PI);
/** From this share of full torque on, the engine burns enough to overcome its own drag. */
const FUELLED = 0.05;
/** With a governor it gives all that it can when it is so much slower than it is asked to be, rpm. */
const GOVERNS = 1000;
/** The limiter gives the fuel back for no more than a hundredth of a second at a time. So it is still at work for so many seconds after it has cut it. */
const LIMITS = 0.1;

export class Engine {
  /** Turning speed, rad/s. */
  spin: number;
  /** 0 to 1: how much air it breathes. Follows the pedal with a lag. */
  private opening = 0;
  /** 0 to 1: what the electronics let it do with that. They work on the ignition, which is at once. */
  private spark = 1;
  private cut = false;
  private limits = 0;
  /** It has breathed water and stands still, whatever the driver does, until it is made ready again. */
  drowned = false;
  /**
   * In the low range of a 4x4 the pedal does not ask for so much torque, but for a speed of the engine, rpm: it gives whatever that takes, up a ledge as on the level, and the vehicle crawls at one
   * pace. Null: an ordinary pedal.
   */
  governor: number | null = null;

  constructor(readonly n: EngineNumbers) {
    this.spin = n.idleRpm / RPM;
  }

  get rpm(): number {
    return this.drowned ? 0 : this.spin * RPM;
  }

  reset(rpm = this.n.idleRpm): void {
    this.spin = Math.max(rpm, this.n.idleRpm) / RPM;
    this.opening = 0;
    this.spark = 1;
    this.cut = false;
    this.limits = 0;
    this.drowned = false;
  }

  /** Once per tick. `wanted` is 0 to 1; `allowed` below 1 is traction control holding it back. */
  breathe(dt: number, wanted: number, allowed: number): void {
    const { n, rpm } = this;
    // at idle it opens the throttle itself, just enough not to stall
    const idling = clamp((n.idleRpm * 1.06 - rpm) / (n.idleRpm * 0.25), 0, 0.6);
    const asked = this.governor === null ? table(n.pedal, wanted) : clamp((this.governor - rpm) / GOVERNS, 0, 1);
    const target = this.drowned ? 0 : Math.max(asked, idling);
    this.opening += (target - this.opening) * damp(n.response, dt);
    this.spark = allowed;
    if (rpm > n.limitRpm) this.cut = true;
    else if (rpm < n.limitRpm - n.limiterBand) this.cut = false;
    this.limits = this.cut && this.opening > FUELLED ? LIMITS : Math.max(0, this.limits - dt);
  }

  /** The limiter holds it back: at its top speed it gets fuel for a moment, then none, again and again. */
  get limited(): boolean {
    return this.limits > 0;
  }

  /** Torque at the crankshaft right now, N m. Negative when it holds the car back. */
  get torque(): number {
    const { n, rpm } = this;
    const drag = table(n.drag, rpm);
    if (this.cut) return -drag;
    const burning = this.opening * this.spark;
    return table(n.torque, rpm) * burning - drag * Math.max(0, 1 - burning / FUELLED);
  }

  /** Most it could give at this speed, N m. */
  most(rpm: number): number {
    return table(this.n.torque, rpm);
  }

  /**
   * How hard it works, for its sound: `torque` as a share of the most that it can give, 0 to 1, or of what it takes to turn it without fuel, 0 to -1. At the limiter, where that jumps between the two
   * all the time, it is what the engine would do if it were allowed to.
   */
  get load(): number {
    if (this.limited) return this.opening * this.spark;
    return shareOf(this.torque, table(this.n.torque, this.rpm), table(this.n.drag, this.rpm));
  }
}

/** A torque as a share of the most in its direction, from -1 to 1. */
export const shareOf = (torque: number, most: number, drag: number): number => (torque >= 0 ? Math.min(1, torque / most) : Math.max(-1, torque / drag));

/** Reads a curve given as [x, y] points, straight between them and level beyond the ends. */
export function table(points: readonly (readonly [number, number])[], x: number): number {
  let k = 1;
  while (k < points.length - 1 && points[k]![0] < x) k++;
  const [a, b] = [points[k - 1]!, points[k]!];
  return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1));
}
