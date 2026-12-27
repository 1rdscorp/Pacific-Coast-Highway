/**
 * One way through a junction, for those who drive in one of the lanes: out of it into a side road, or from there into it. The front axle of a vehicle follows it.
 *
 * Places on it are told in metres along the lane, as if that went on: `at` is where one leaves the lane, or is back in it. So somebody who has turned off is further along than `at`, and somebody who comes
 * out has not got there yet.
 */
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Ground } from '../map/Ground';
import type { Lane } from './Lane';

/** Distance between two points of a track, metres. */
export const STEP = 0.5;
/** Bends are measured over so many points to either side. */
const EVEN = 5;
/** Whoever leaves the lane from another place than its middle gets onto the line of the track within so many metres. */
const EASES = 14;
/** So far from the junction, metres, it does not matter any more where somebody is in the eyes of those who drive on the highway. */
const FAR = 25;

export class Track {
  readonly length: number;
  readonly at: number;
  /** Of its tightest bend, metres. */
  readonly radius: number;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  /** Metres to the right of the centreline; how much further along the lane one is by this count than by the eye; and 1 / radius, to the right. */
  private readonly sides: Float32Array;
  private readonly lags: Float32Array;
  private readonly bends: Float32Array;

  /** `points` lie `STEP` metres apart, in the order in which one drives. Beside the highway vehicles stand on the `ground`. */
  constructor(readonly lane: Lane, readonly leaves: boolean, points: readonly (readonly [x: number, z: number])[], readonly ground: Pick<Ground, 'height'>) {
    const { road, way } = lane;
    const n = points.length;
    const empty = () => new Float32Array(n);
    this.length = (n - 1) * STEP;
    this.xs = Float64Array.from(points, ([x]) => x);
    this.zs = Float64Array.from(points, ([, z]) => z);
    [this.sides, this.lags, this.bends] = [empty(), empty(), empty()];
    const [joint, step] = leaves ? [0, 1] : [n - 1, -1]; // from the lane on into the side road
    this.at = lane.s(road.nearest(...points[joint]!).s);
    let [side, along] = [0, this.at];
    for (let i = 0; i < n; i++) {
      const k = joint + i * step;
      if (i * STEP < FAR) {
        const place = road.nearest(this.xs[k]!, this.zs[k]!);
        side = place.d * way;
        along = lane.s(place.s);
      } else side += Math.sign(side) * STEP;
      this.sides[k] = side;
      this.lags[k] = this.at + step * i * STEP - along;
      const [a, b] = [Math.max(0, k - EVEN), Math.min(n - 1, k + EVEN)];
      if (k - a > 1 && b - k > 1) this.bends[k] = wrapAngle(this.heading(k, b) - this.heading(a, k)) / (((b - a) / 2) * STEP);
    }
    this.radius = 1 / this.bends.reduce((most, bend) => Math.max(most, Math.abs(bend)), 0);
  }

  /** Whether this place is on the track, and not on the lane. */
  has(x: number): boolean {
    return this.leaves ? x > this.at : x < this.at;
  }

  /** The place where it ends in the side road, or begins there. */
  get far(): number {
    return this.at + (this.leaves ? this.length : -this.length);
  }

  /** On the way out: where the front axle is so many metres from the middle of the highway. */
  before(metres: number): number {
    let k = this.sides.length - 1;
    while (k > 0 && Math.abs(this.sides[k]!) < metres) k--;
    return this.at - this.length + k * STEP;
  }

  /** On the way out: how much is left at this place, 0 to 1, of the difference between the driver's own place in the lane and its middle, where the track begins. */
  rest(x: number): number {
    return this.leaves ? 1 - smoothstep(0, EASES, x - this.at) : 0;
  }

  side(x: number): number { return this.read(this.sides, x); }
  lag(x: number): number { return this.read(this.lags, x); }
  bend(x: number): number { return this.read(this.bends, x); }

  /** On the map, `strays` metres to the right of the track. Beyond its end it goes straight on. */
  point(x: number, out: { x: number; z: number }, strays = 0): void {
    const { xs, zs } = this;
    const f = this.count(x);
    const i = clamp(Math.floor(f), 0, xs.length - 2);
    out.x = lerp(xs[i]!, xs[i + 1]!, f - i);
    out.z = lerp(zs[i]!, zs[i + 1]!, f - i);
    if (!strays) return;
    this.point(x - STEP, before);
    this.point(x + STEP, after);
    const [dx, dz] = [after.x - before.x, after.z - before.z];
    const share = strays / Math.hypot(dx, dz);
    out.x -= dz * share;
    out.z += dx * share;
  }

  private count(x: number): number {
    return (x - this.at + (this.leaves ? 0 : this.length)) / STEP;
  }

  private read(values: Float32Array, x: number): number {
    const f = clamp(this.count(x), 0, values.length - 1.001);
    const i = Math.floor(f);
    return lerp(values[i]!, values[i + 1]!, f - i);
  }

  /** Clockwise, as seen from above. */
  private heading(from: number, to: number): number {
    return Math.atan2(this.xs[to]! - this.xs[from]!, this.zs[from]! - this.zs[to]!);
  }
}

const before = { x: 0, z: 0 };
const after = { x: 0, z: 0 };
