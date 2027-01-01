/**
 * Small creeks: where their water stands, and how fast it runs. tools/map cuts their beds into the land and writes the line of the water. world/trails/CreekView.ts draws it, plants keep out of it, and
 * tyres and bodies ask here.
 */
import type { CreekInfo } from '../types';

export interface WaterHere {
  /** Height of the water, metres above the sea; how fast it runs, m/s, and which way on the map. */
  level: number; speed: number; tx: number; tz: number;
}

/** Water runs this fast on level ground, m/s, and so much faster for each metre that it falls per metre. */
const RUNS = { level: 0.35, steep: 9, most: 2.4 };
/** Water is looked for up to so far beyond its width, metres: the ground decides where it ends. */
const BANK = 1;

export class Creek {
  readonly points: CreekInfo['points'];
  /** Seconds that the water needs from its first point to each. */
  readonly time: Float32Array;
  readonly speed: Float32Array;
  private readonly box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };

  constructor({ points }: CreekInfo) {
    this.points = points;
    const n = points.length;
    this.time = new Float32Array(n);
    this.speed = new Float32Array(n);
    const { box } = this;
    points.forEach(([x, z, , width], k) => {
      const [a, b] = [points[Math.max(0, k - 2)]!, points[Math.min(n - 1, k + 2)]!];
      const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      this.speed[k] = Math.min(RUNS.most, RUNS.level + RUNS.steep * Math.max(0, a[2] - b[2]) / far);
      if (k) this.time[k] = this.time[k - 1]! + (2 * Math.hypot(x - points[k - 1]![0], z - points[k - 1]![1])) / (this.speed[k]! + this.speed[k - 1]!);
      const reach = width / 2 + BANK;
      box.x0 = Math.min(box.x0, x - reach);
      box.x1 = Math.max(box.x1, x + reach);
      box.z0 = Math.min(box.z0, z - reach);
      box.z1 = Math.max(box.z1, z + reach);
    });
  }

  /** Whether water may lie within `reach` metres of a place. */
  near(x: number, z: number, reach: number): boolean {
    return this.beside(x, z, reach) < reach;
  }

  /** Metres from a place to the edge of the water, as wide as the creek says it is; less than 0 in it. Infinity further away than `reach`. */
  beside(x: number, z: number, reach = BANK): number {
    const k = this.nearest(x, z, reach);
    if (k < 0) return Infinity;
    const [px, pz, , width] = this.points[k]!;
    return Math.hypot(px - x, pz - z) - width / 2;
  }

  /** The water at a place on the map, or null where none is: whoever knows the height of the ground there knows how deep it is. */
  at(x: number, z: number, out: WaterHere): WaterHere | null {
    const { points } = this;
    const k = this.nearest(x, z, 0);
    if (k < 0) return null;
    const p = points[k]!;
    if (Math.hypot(p[0] - x, p[1] - z) > p[3] / 2 + BANK) return null;
    const a = points[Math.max(0, k - 1)]!, b = points[Math.min(points.length - 1, k + 1)]!;
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.tx = (b[0] - a[0]) / far;
    out.tz = (b[1] - a[1]) / far;
    out.level = p[2] + ((b[2] - a[2]) / far) * ((x - p[0]) * out.tx + (z - p[1]) * out.tz);
    out.speed = this.speed[k]!;
    return out;
  }

  /** Number of the nearest point, or -1 if the place is further than `reach` from the square around the creek. */
  private nearest(x: number, z: number, reach: number): number {
    const { box: { x0, z0, x1, z1 }, points } = this;
    if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) return -1;
    let best = Infinity, at = 0;
    for (let k = 0; k < points.length; k++) {
      const q = (points[k]![0] - x) ** 2 + (points[k]![1] - z) ** 2;
      if (q < best) {
        best = q;
        at = k;
      }
    }
    return at;
  }
}
