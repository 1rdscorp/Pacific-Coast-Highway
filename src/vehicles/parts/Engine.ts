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

export class Engine {
  /** Turning speed, rad/s. */
  spin: number;
  /** 0 to 1: how much air it breathes. Follows the pedal with a lag. */
  private opening = 0;
  /** 0 to 1: what the electronics let it do with that. They work on the ignition, which is at once. */
  private spark = 1;
  private cut = false;

  constructor(readonly n: EngineNumbers) {
    this.spin = n.idleRpm / RPM;
  }

  get rpm(): number {
    return this.spin * RPM;
  }

  reset(rpm = this.n.idleRpm): void {
    this.spin = Math.max(rpm, this.n.idleRpm) / RPM;
    this.opening = 0;
    this.spark = 1;
    this.cut = false;
  }

  /** Once per tick. `wanted` is 0 to 1; `allowed` below 1 is traction control holding it back. */
  breathe(dt: number, wanted: number, allowed: number): void {
    const { n, rpm } = this;
    // at idle it opens the throttle itself, just enough not to stall
    const idling = clamp((n.idleRpm * 1.06 - rpm) / (n.idleRpm * 0.25), 0, 0.6);
    const target = Math.max(table(n.pedal, wanted), idling);
    this.opening += (target - this.opening) * damp(n.response, dt);
    this.spark = allowed;
    if (rpm > n.limitRpm) this.cut = true;
    else if (rpm < n.limitRpm - n.limiterBand) this.cut = false;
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
}

/** Reads a curve given as [x, y] points, straight between them and level beyond the ends. */
export function table(points: readonly (readonly [number, number])[], x: number): number {
  let k = 1;
  while (k < points.length - 1 && points[k]![0] < x) k++;
  const [a, b] = [points[k - 1]!, points[k]!];
  return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1));
}
