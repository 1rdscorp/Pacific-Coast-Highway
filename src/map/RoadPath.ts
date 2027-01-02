/**
 * The road as a smooth curve you can ask questions of.
 *
 * `s` is metres along the route from its start. `d` is metres sideways, positive to the right when
 * facing along the route (the ocean side in Big Sur). Positions are map coordinates.
 */
import { clamp, hypot, lerp } from '../core/math';
import type { RoadChannel } from './types';

export interface RoadPoint {
  s: number;
  x: number; y: number; z: number;
  /** Unit direction of travel on the ground plane. */
  tx: number; tz: number;
  /** Rise per metre along the route. */
  grade: number;
  /** Angle from north (-z), clockwise towards east (+x). three.js rotation.y = -heading for a model facing -z. */
  heading: number;
  /** 1 / radius, positive when bending right. */
  curvature: number;
}

export interface RoadLocation {
  s: number;
  d: number;
  /** Straight-line distance to the centreline. */
  distance: number;
}

export interface RoadSurface {
  height: number;
  /** Unit normal. */
  nx: number; ny: number; nz: number;
  /** Null on a shoulder that is not paved: see roadEdge.ts. */
  kind: 'asphalt' | 'concrete' | null;
  bridge: boolean;
}

const CELL = 32;
/** Cells are numbered from so far west and north of the origin of the map, 262 km. The numbers stay small enough for the browser to keep them without making an object for each. */
const CELLS = 8192;
const cellKey = (i: number, j: number): number => (i + CELLS) * 2 * CELLS + j + CELLS;

export class RoadPath {
  readonly count: number;
  readonly length: number;
  private readonly grid = new Map<number, number[]>();
  private readonly tx: Float32Array;
  private readonly tz: Float32Array;
  private readonly curv: Float32Array;

  constructor(readonly ch: Record<RoadChannel, Float32Array>, readonly spacing: number, readonly verge: number) {
    const n = (this.count = ch.x.length);
    this.length = (n - 1) * spacing;
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // a slightly wide difference hides the millimetre rounding of the stored positions
      const a = Math.max(0, i - 2);
      const b = Math.min(n - 1, i + 2);
      const dx = ch.x[b]! - ch.x[a]!;
      const dz = ch.z[b]! - ch.z[a]!;
      const len = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / len;
      this.tz[i] = dz / len;
      const key = cellKey(Math.floor(ch.x[i]! / CELL), Math.floor(ch.z[i]! / CELL));
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 3);
      const b = Math.min(n - 1, i + 3);
      const cross = this.tx[a]! * this.tz[b]! - this.tz[a]! * this.tx[b]!;
      this.curv[i] = Math.asin(clamp(cross, -1, 1)) / ((b - a) * spacing);
    }
  }

  /** Linear interpolation of any stored channel. */
  value(channel: RoadChannel, s: number): number {
    const a = this.ch[channel];
    const f = clamp(s / this.spacing, 0, this.count - 1);
    const i = Math.min(Math.floor(f), this.count - 2);
    return lerp(a[i]!, a[i + 1]!, f - i);
  }

  /** The same without interpolation, for channels that jump from one value to the next, such as the speed limit. */
  nearestValue(channel: RoadChannel, s: number): number {
    return this.ch[channel][clamp(Math.round(s / this.spacing), 0, this.count - 1)]!;
  }

  /** Smooth position and direction at `s` (cubic between stations, clamped to the ends). */
  at(s: number, out: RoadPoint = {} as RoadPoint): RoadPoint {
    const n = this.count;
    const f = clamp(s / this.spacing, 0, n - 1);
    const i = Math.min(Math.floor(f), n - 2);
    const t = f - i;
    const { x, y, z } = this.ch;
    const i0 = Math.max(i - 1, 0);
    const i3 = Math.min(i + 2, n - 1);
    out.s = f * this.spacing;
    out.x = cubic(x[i0]!, x[i]!, x[i + 1]!, x[i3]!, t);
    out.y = cubic(y[i0]!, y[i]!, y[i + 1]!, y[i3]!, t);
    out.z = cubic(z[i0]!, z[i]!, z[i + 1]!, z[i3]!, t);
    out.grade = cubicSlope(y[i0]!, y[i]!, y[i + 1]!, y[i3]!, t) / this.spacing;
    const tx = lerp(this.tx[i]!, this.tx[i + 1]!, t);
    const tz = lerp(this.tz[i]!, this.tz[i + 1]!, t);
    const len = hypot(tx, tz) || 1;
    out.tx = tx / len;
    out.tz = tz / len;
    out.heading = Math.atan2(out.tx, -out.tz);
    out.curvature = lerp(this.curv[i]!, this.curv[i + 1]!, t);
    return out;
  }

  /** Map position of a point `d` metres to the right of the centreline at `s`, on the road surface. */
  offset(s: number, d: number, out: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
    const p = this.at(s, scratch);
    out.x = p.x - p.tz * d;
    out.z = p.z + p.tx * d;
    out.y = this.height(s, d);
    return out;
  }

  /** Nearest place on the road, or null if it is further than `reach` metres away. */
  locate(x: number, z: number, reach = 40, out: RoadLocation = { s: 0, d: 0, distance: 0 }): RoadLocation | null {
    const c = Math.ceil(reach / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best = Infinity;
    let at = -1;
    for (let i = cx - c; i <= cx + c; i++) {
      for (let j = cz - c; j <= cz + c; j++) {
        const list = this.grid.get(cellKey(i, j));
        if (!list) continue;
        for (const k of list) {
          const q = (this.ch.x[k]! - x) ** 2 + (this.ch.z[k]! - z) ** 2;
          if (q < best) {
            best = q;
            at = k;
          }
        }
      }
    }
    if (at < 0) return null;
    const place = this.refine(at, x, z, out);
    return place.distance <= reach ? place : null;
  }

  /** Nearest place on the road, however far away. */
  nearest(x: number, z: number): RoadLocation {
    const close = this.locate(x, z, 100);
    if (close) return close;
    let best = Infinity;
    let at = 0;
    for (let k = 0; k < this.count; k++) {
      const q = (this.ch.x[k]! - x) ** 2 + (this.ch.z[k]! - z) ** 2;
      if (q < best) {
        best = q;
        at = k;
      }
    }
    return this.refine(at, x, z, { s: 0, d: 0, distance: 0 });
  }

  /** Between stations, by stepping along the tangent from the nearest one, but never past its neighbours. */
  private refine(at: number, x: number, z: number, out: RoadLocation): RoadLocation {
    const from = Math.max(0, at - 1) * this.spacing;
    const to = Math.min(this.count - 1, at + 1) * this.spacing;
    let s = at * this.spacing;
    let p = this.at(s, scratch);
    for (let k = 0; k < 3; k++) {
      s = clamp(s + (x - p.x) * p.tx + (z - p.z) * p.tz, from, to);
      p = this.at(s, scratch);
    }
    out.s = s;
    out.d = -(x - p.x) * p.tz + (z - p.z) * p.tx;
    out.distance = hypot(x - p.x, z - p.z);
    return out;
  }

  /** Outer edge of the drivable strip on the side of `d` (asphalt plus shoulder or pullout). */
  edge(s: number, d: number): number {
    return this.value(d < 0 ? 'gravel_l' : 'gravel_r', s);
  }

  isBridge(s: number): boolean {
    return this.ch.bridge[clamp(Math.round(s / this.spacing), 0, this.count - 1)]! > 0.5;
  }

  /** Height of the road surface. Beyond the shoulder it simply carries on at the shoulder's slope. */
  height(s: number, d: number): number {
    const left = d < 0;
    const a = Math.abs(d);
    const paved = this.value(left ? 'paved_l' : 'paved_r', s);
    const y = this.at(s, scratch2).y + this.value(left ? 'slope_l' : 'slope_r', s) * Math.min(a, paved);
    return a > paved ? y + this.value(left ? 'gslope_l' : 'gslope_r', s) * (a - paved) : y;
  }

  /** Full surface query, or null when (s, d) is off the drivable strip. */
  surface(s: number, d: number, margin = 0): RoadSurface | null {
    if (Math.abs(d) > this.edge(s, d) + margin) return null;
    const left = d < 0;
    const onPaved = Math.abs(d) <= this.value(left ? 'paved_l' : 'paved_r', s);
    const height = this.height(s, d);
    const e = 0.25;
    const along = (this.height(s + e, d) - this.height(s - e, d)) / (2 * e);
    const across = (this.height(s, d + e) - this.height(s, d - e)) / (2 * e);
    const p = this.at(s, scratch);
    // right-hand vector is (-tz, tx)
    const gx = along * p.tx - across * p.tz;
    const gz = along * p.tz + across * p.tx;
    const len = Math.hypot(gx, 1, gz);
    const bridge = this.isBridge(s);
    const hard = this.value(left ? 'hard_l' : 'hard_r', s) > 0.5;
    return { height, nx: -gx / len, ny: 1 / len, nz: -gz / len, kind: bridge ? 'concrete' : onPaved || hard ? 'asphalt' : null, bridge };
  }
}

const scratch = {} as RoadPoint;
const scratch2 = {} as RoadPoint;

function cubic(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
function cubicSlope(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (c - a + 2 * t * (2 * a - 5 * b + 4 * c - d) + 3 * t * t * (3 * (b - c) + d - a));
}
