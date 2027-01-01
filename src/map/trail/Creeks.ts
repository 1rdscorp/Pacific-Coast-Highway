/**
 * Small creeks: where their water stands and how deep it is over the ground. tools/map cuts their beds into the land, and writes the line of the water: world/trails/Creek.ts draws it, tyres and bodies ask here.
 */
/** x, z and height of the water in the middle, its width and its depth there, metres. Points lie a metre apart, downstream. */
export type CreekPoint = readonly number[];

export interface WaterHere {
  /** Height of the water, metres above the sea; how fast it runs, m/s, and which way on the map. */
  level: number; speed: number; tx: number; tz: number;
}

/** Water runs this fast on level ground, m/s, and so much faster for each metre that it falls per metre. */
const RUNS = { level: 0.35, steep: 9, most: 2.4 };

export class Creek {
  /** Seconds that the water needs from its first point to each. */
  readonly time: Float32Array;
  readonly speed: Float32Array;
  private readonly box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };

  constructor(readonly points: readonly CreekPoint[]) {
    const n = points.length;
    this.time = new Float32Array(n);
    this.speed = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const [a, b] = [points[Math.max(0, k - 2)]!, points[Math.min(n - 1, k + 2)]!];
      const far = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
      this.speed[k] = Math.min(RUNS.most, RUNS.level + RUNS.steep * Math.max(0, a[2]! - b[2]!) / far);
      const [x, z] = points[k] as [number, number];
      if (k) this.time[k] = this.time[k - 1]! + (2 * Math.hypot(x - points[k - 1]![0]!, z - points[k - 1]![1]!)) / (this.speed[k]! + this.speed[k - 1]!);
      this.box = { x0: Math.min(this.box.x0, x - 6), z0: Math.min(this.box.z0, z - 6), x1: Math.max(this.box.x1, x + 6), z1: Math.max(this.box.z1, z + 6) };
    }
  }

  /** Whether water may lie within `reach` metres of a place. */
  near(x: number, z: number, reach: number): boolean {
    const { x0, z0, x1, z1 } = this.box;
    return x > x0 - reach && x < x1 + reach && z > z0 - reach && z < z1 + reach && this.points.some((p) => Math.hypot(p[0]! - x, p[1]! - z) < reach + p[3]! / 2);
  }

  /** The water at a place on the map, or null where none is: whoever knows the height of the ground there knows how deep it is. */
  at(x: number, z: number, out: WaterHere): WaterHere | null {
    const { x0, z0, x1, z1 } = this.box;
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    let best = Infinity, at = 0;
    for (let k = 0; k < this.points.length; k++) {
      const q = (this.points[k]![0]! - x) ** 2 + (this.points[k]![1]! - z) ** 2;
      if (q < best) [best, at] = [q, k];
    }
    const p = this.points[at]!;
    if (best > (p[3]! / 2 + 1) ** 2) return null;
    const [a, b] = [this.points[Math.max(0, at - 1)]!, this.points[Math.min(this.points.length - 1, at + 1)]!];
    const far = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
    out.tx = (b[0]! - a[0]!) / far;
    out.tz = (b[1]! - a[1]!) / far;
    out.level = p[2]! + ((b[2]! - a[2]!) / far) * ((x - p[0]!) * out.tx + (z - p[1]!) * out.tz);
    out.speed = this.speed[at]!;
    return out;
  }
}
