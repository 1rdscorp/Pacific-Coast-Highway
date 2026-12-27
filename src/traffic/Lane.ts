/**
 * One direction of the road as its drivers meet it: `x` counts the metres that they have travelled, from the end of the map at which they come in, and `y` the metres to the right of the centreline
 * as they see it, so that their lane has its middle at +1.8 in both directions.
 */
import { PHYSICS } from '../config/physics';
import { TRAFFIC } from '../config/traffic';
import { clamp, lerp, MPS_TO_MPH } from '../core/math';
import type { RoadPath } from '../map/RoadPath';

const FEET = 0.3048;
/** A driver flattens bends that are shorter than this: the curvature is evened out over so many metres to either side. */
const EVEN = 16;
/** The line that they take has a radius so much larger than that of the lane. */
const FLATTER = 1.05;
/** Bank towards the inside that counts, as a share: laid out the wrong way, and the most. */
const BANK = [-0.06, 0.1] as const;
/** The speed on the straight before a bend that the formula is asked for, mph, and the fastest that anybody drives, m/s. */
const TANGENT = 50;
const FASTEST = 40;
/** For the line of motorcycles: a place in a bend is compared with what the road does so many metres before and after it. */
const APEX = 45;

/**
 * The speed at which the average driver takes a bend of so many metres radius, m/s. `bank` is its slope towards the inside, as a share. Bonneson and others 2007, Texas Transportation Institute,
 * report 0-5439-1, equation 31, from 6,677 cars in 41 bends.
 */
export function bendSpeed(radius: number, bank: number): number {
  const r = radius / FEET;
  const pull = 0.112 - 0.00066 * TANGENT + 0.000091 * TANGENT ** 2 + bank;
  return Math.sqrt(Math.max(15 * r * pull, 60) / (1 + 0.00136 * r)) / MPS_TO_MPH;
}

export class Lane {
  /** Metres that one drives from the one end of the map to the other. */
  readonly length: number;
  /** 1 / radius, positive when it bends to the right. */
  private readonly bends: Float32Array;
  /** Rise per metre. */
  private readonly grades: Float32Array;
  /** Posted speed limit, and the speed of the average driver of a car as far as bends allow, slowing down in time for the next one, m/s. */
  private readonly limits: Float32Array;
  private readonly paces: Float32Array;
  /** How much more it bends here than before and after, 1 / metres: above 0 in the middle of a right-hand bend. */
  private readonly peaks: Float32Array;

  constructor(readonly road: RoadPath, readonly way: 1 | -1) {
    const { count: n, spacing } = road;
    this.length = road.length;
    const empty = () => new Float32Array(n);
    [this.bends, this.grades, this.limits, this.paces, this.peaks] = [empty(), empty(), empty(), empty(), empty()];
    const banks = way > 0 ? road.ch.slope_r : road.ch.slope_l;
    const raw = empty();
    for (let k = 0; k < n; k++) {
      const { curvature, grade } = road.at(this.s(k * spacing));
      raw[k] = curvature * way;
      this.grades[k] = grade * way;
      this.limits[k] = road.nearestValue('limit', this.s(k * spacing)) / MPS_TO_MPH;
    }
    even(raw, Math.round(EVEN / spacing), this.bends);
    even(this.bends, Math.round(APEX / spacing), this.peaks);
    for (let k = 0; k < n; k++) {
      const bend = this.bends[k]!;
      this.peaks[k] = bend - this.peaks[k]!;
      const bank = clamp(-banks[way > 0 ? k : n - 1 - k]! * Math.sign(bend), ...BANK);
      this.paces[k] = Math.min(FASTEST, bendSpeed(FLATTER / Math.max(Math.abs(bend), 1e-5), bank));
    }
    // seen from its far end: before every bend they slow down gently
    for (let k = n - 2; k >= 0; k--) this.paces[k] = Math.min(this.paces[k]!, Math.sqrt(this.paces[k + 1]! ** 2 + 2 * TRAFFIC.bends.braking * spacing));
  }

  /** Metres along the route at a place of this lane, and the other way round. It is the same sum. */
  s(x: number): number {
    return this.way > 0 ? x : this.length - x;
  }

  bend(x: number): number { return this.read(this.bends, x); }
  grade(x: number): number { return this.read(this.grades, x); }
  limit(x: number): number { return this.read(this.limits, x); }
  pace(x: number): number { return this.read(this.paces, x); }
  peak(x: number): number { return this.read(this.peaks, x); }

  /** From the centreline to where the gravel ends on their own side, metres. */
  edge(x: number): number {
    return this.road.edge(this.s(x), this.way);
  }

  private read(values: Float32Array, x: number): number {
    const f = clamp(x / this.road.spacing, 0, values.length - 1.001);
    const i = Math.floor(f);
    return lerp(values[i]!, values[i + 1]!, f - i);
  }
}

/** The middle of the lane, metres from the centreline. */
export const MIDDLE = PHYSICS.autopilot.laneCenter;

/** Puts into `out` the mean of `values` over `reach` places to either side. */
function even(values: Float32Array, reach: number, out: Float32Array): void {
  let sum = 0;
  for (let k = -reach; k < values.length + reach; k++) {
    if (k + reach < values.length) sum += values[k + reach]!;
    if (k - reach - 1 >= 0) sum -= values[k - reach - 1]!;
    if (k >= 0 && k < values.length) out[k] = sum / (Math.min(values.length - 1, k + reach) - Math.max(0, k - reach) + 1);
  }
}
