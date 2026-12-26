/**
 * Real shapes for steep rock near the camera: a fine skin in front of a terrain tile. The map knows one height per metre, so a cliff in it is as smooth as cloth. Here the
 * tile's own triangles are split until they are small enough, and every corner is pushed out as far as rock stands out there (relief.ts). Towards the edge of the
 * rock the skin sinks into the ground, so there is no rim.
 *
 * There are two levels of detail in one: the corners of the coarse one come first. Every corner that only the fine one has also knows how far out the coarse one is
 * there and which way it faces, and slides to that with distance. Runs in a worker, and in tests.
 */
import { lerp, smoothstep } from '../../core/math';
import type { Kind } from '../terrain/rockKinds';
import type { Relief } from './relief';

/** One quarter of the finest kind of tile, whose samples are a metre apart. */
export interface CragPlot {
  /** Squares along one side of the tile, and which quarter: 0 north-west, 1 north-east, 2 south-west, 3 south-east. */
  cells: number;
  quarter: number;
  /** Map position of the tile's north-west corner. */
  x0: number; z0: number;
  /** (cells + 3)^2 heights with a border of one sample. */
  heights: Float32Array;
  /** For each of the first (cells + 1)^2 corners of the tile, four bytes each: rock, sand, earth, green cover; and open sky first of four. */
  ground: Uint8Array;
  sky: Uint8Array;
  /** 255 where the gravel beside the road lies, falling to 0 a few metres beyond, for the same corners. Null if the road is far. */
  beside: Uint8Array | null;
}

export interface CragMesh {
  /** Per corner, in steps of STEP metres: place on the surface of the map, from the north-west corner of the quarter and from the height `middle`; and how far rock stands out. */
  base: Int16Array;
  /** Per corner, as shares of 127: x and z of the way in which that surface faces, how far out the coarse level is (in OUT metres), and open sky. */
  face: Int8Array;
  /** Per corner, as shares of 127: the way in which the rock itself faces, and how deep the corner lies in a crack, from -1 on an edge to 1. And the same on the coarse level. */
  normal: Int8Array;
  coarse: Int8Array;
  /** Triangles of the fine level, then those of the coarse one, which uses only the first corners. */
  index: Uint16Array | Uint32Array;
  fineCount: number;
  middle: number;
  low: number; high: number;
}

export const STEP = 1 / 256;
/** Most that rock can stand out, metres: what 127 stands for. */
export const OUT = 1.6;
/** Edges longer than this are split in the middle: on the coarse level, then on the fine one, metres. A quarter with more rock than `large`, square metres, has less detail. */
const EDGES = { coarse: 1.05, fine: 0.52, large: 4000, fineOnLarge: 0.75 } as const;
/** Where the ground is not rock, the skin lies this far below it, metres. */
const SUNK = 0.1;
/**
 * Rock shows its shape from the first steepness (rise per metre) on, fully from the second. By the sea, where the waves have washed it bare, flatter rock does too: below
 * the first height, metres.
 */
const STEEP = [0.55, 0.95] as const;
const WASHED = { steep: [0.1, 0.3], below: [6, 10] } as const;
/** Rock begins to stand out where more than this share of the ground around a place is rock. */
const BEGINS = 0.22;
/** Cracks are measured against the surroundings, by this many rounds of evening out, and this deep a crack counts as fully dark, metres. */
const CRACKS = { rounds: 5, deep: 0.22 };

/** Null where the quarter has no steep rock. */
export function buildCrag(plot: CragPlot, relief: Relief, kindAt: (x: number, z: number) => Kind): CragMesh | null {
  const skin = new Skin(plot, relief, kindAt);
  if (!skin.triangles.length) return null;
  skin.split(EDGES.coarse);
  skin.settle();
  const coarse = { triangles: skin.triangles, inside: skin.inside };
  skin.split(skin.area() > EDGES.large ? EDGES.fineOnLarge : EDGES.fine);
  return skin.finish(coarse.triangles, coarse.inside);
}

/** A list of numbers that grows. */
class Grown {
  data: Float32Array;
  constructor(readonly width: number) {
    this.data = new Float32Array(4096 * width);
  }
  room(count: number): void {
    if (count * this.width <= this.data.length) return;
    const more = new Float32Array(this.data.length * 2);
    more.set(this.data);
    this.data = more;
  }
}

/**
 * Numbers kept for each corner: x, y and z in the tile, the way the surface faces there, share of rock, open sky, how far out rock stands on the fine level and on the
 * coarse one, and the way rock faces on the coarse one and how deep in a crack it lies there.
 */
const WIDTH = 14;
const [ROCK, SKY, FINE, COARSE, COARSE_NORMAL, COARSE_CRACK] = [6, 7, 8, 9, 10, 13];

class Skin {
  private readonly corners = new Grown(WIDTH);
  count = 0;
  triangles: number[] = [];
  /** For each triangle 1 if it belongs to the quarter, 0 if it is there only to smooth the light across its edge. */
  inside: number[] = [];
  /** The coarse level is being made: its corners are the same on both. */
  private rough = true;

  constructor(private readonly plot: CragPlot, private readonly relief: Relief, private readonly kindAt: (x: number, z: number) => Kind) {
    const half = plot.cells / 2;
    const [c0, r0] = [(plot.quarter & 1) * half - 1, (plot.quarter >> 1) * half - 1];
    const n = half + 3;
    const corner = new Int32Array(n * n).fill(-1);
    const rock = this.rockAround(c0, r0, n);
    const use = (r: number, c: number): number => {
      const k = r * n + c;
      if (corner[k]! < 0) corner[k] = this.gridCorner(c0 + c, r0 + r, rock[k]!);
      return corner[k]!;
    };
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const k = r * n + c;
        if (Math.max(rock[k]!, rock[k + 1]!, rock[k + n]!, rock[k + n + 1]!) < 0.05) continue;
        const [nw, ne, sw, se] = [use(r, c), use(r, c + 1), use(r + 1, c), use(r + 1, c + 1)];
        this.triangles.push(nw, sw, ne, ne, sw, se); // the same two triangles that the tile draws
        const own = r > 0 && c > 0 && r < n - 2 && c < n - 2 ? 1 : 0;
        this.inside.push(own, own);
      }
    }
    if (!this.inside.includes(1)) this.triangles.length = 0;
  }

  private height(c: number, r: number): number {
    const { cells, heights } = this.plot;
    const inside = (v: number) => Math.min(Math.max(v, -1), cells + 1) + 1;
    return heights[inside(r) * (cells + 3) + inside(c)]!;
  }

  /** Rise per metre to the east and to the south. */
  private rise(c: number, r: number): [number, number] {
    const { cells } = this.plot;
    const span = (v: number) => (v < 0 || v > cells ? 1 : 2);
    return [(this.height(c + 1, r) - this.height(c - 1, r)) / span(c), (this.height(c, r + 1) - this.height(c, r - 1)) / span(r)];
  }

  /**
   * Share of bare steep rock at n by n grid points from these on, 0 to 1, each evened out with its neighbours. The map knows rock by whole squares, and the edge of the skin would be
   * a saw with teeth of a metre.
   */
  private rockAround(c0: number, r0: number, n: number): Float32Array {
    const { cells } = this.plot;
    const wide = n + 2;
    const own = Float32Array.from({ length: wide * wide }, (_, k) => this.rockAt(c0 - 1 + (k % wide), r0 - 1 + Math.floor(k / wide)));
    return Float32Array.from({ length: n * n }, (_, k) => {
      const [c, r] = [k % n, Math.floor(k / n)];
      // the line between two tiles is evened out along itself: neither of them knows the squares of the other
      const [across, down] = [c0 + c > 0 && c0 + c < cells ? 1 : 0, r0 + r > 0 && r0 + r < cells ? 1 : 0];
      let [sum, all] = [0, 0];
      for (let j = -down; j <= down; j++) {
        for (let i = -across; i <= across; i++) {
          const share = (2 - Math.abs(i)) * (2 - Math.abs(j));
          sum += share * own[(r + 1 + j) * wide + c + 1 + i]!;
          all += share;
        }
      }
      return Math.max(0, (sum / all - BEGINS) / (1 - BEGINS)) * this.free(c0 + c, r0 + r);
    });
  }

  /** 0 on the gravel beside the road, which stays clear of rock, 1 a few metres beyond. */
  private free(c: number, r: number): number {
    const { cells, beside } = this.plot;
    return beside ? smoothstep(0.96, 0.55, beside[Math.min(Math.max(r, 0), cells) * (cells + 1) + Math.min(Math.max(c, 0), cells)]! / 255) : 1;
  }

  /** What the map says about rock at one grid point. */
  private rockAt(c: number, r: number): number {
    const { cells, ground } = this.plot;
    const [gx, gz] = this.rise(c, r);
    const slope = Math.hypot(gx, gz);
    const height = this.height(c, r);
    if (slope <= WASHED.steep[0] || height < -1.5) return 0;
    const washed = smoothstep(WASHED.below[1], WASHED.below[0], height);
    const steep = [0, 1].map((n) => lerp(STEEP[n]!, WASHED.steep[n]!, washed)) as [number, number];
    const k = Math.min(Math.max(r, 0), cells) * (cells + 1) + Math.min(Math.max(c, 0), cells);
    const up = 1 / Math.hypot(1, slope);
    // steep ground that is green stays overgrown: the same rule as in terrain/groundRules.ts
    const overgrown = smoothstep(0.3, 0.7, ground[k * 4 + 3]! / 255) * smoothstep(0.5, 0.669, up);
    return smoothstep(...steep, slope) * smoothstep(0.25, 0.75, ground[k * 4]! / 255) * (1 - overgrown) * this.free(c, r);
  }

  private gridCorner(c: number, r: number, rock: number): number {
    const { cells, sky } = this.plot;
    const [gx, gz] = this.rise(c, r);
    const long = Math.hypot(gx, 1, gz);
    const k = Math.min(Math.max(r, 0), cells) * (cells + 1) + Math.min(Math.max(c, 0), cells);
    this.corners.room(this.count + 1);
    const { data } = this.corners;
    data.set([c, this.height(c, r), r, -gx / long, 1 / long, -gz / long, rock, sky[k * 4]! / 255], this.count * WIDTH);
    data[this.count * WIDTH + FINE] = data[this.count * WIDTH + COARSE] = this.outAt(this.count);
    return this.count++;
  }

  /** How far rock stands out at a corner whose place is known, metres. Below 0 it lies under the ground. */
  private outAt(k: number): number {
    const { data } = this.corners;
    const o = k * WIDTH;
    const rock = data[o + ROCK]!;
    const [x, z] = [data[o]! + this.plot.x0, data[o + 2]! + this.plot.z0];
    const own = this.relief.out(this.kindAt(x, z), x, data[o + 1]!, z, data[o + 3]!, data[o + 4]!, data[o + 5]!);
    return Math.min(OUT, rock * own - (1 - rock) * SUNK);
  }

  /** A new corner halfway between two others. */
  private halfway(a: number, b: number): number {
    this.corners.room(this.count + 1);
    const { data } = this.corners;
    const [p, q, o] = [a * WIDTH, b * WIDTH, this.count * WIDTH];
    for (let k = 0; k < WIDTH; k++) data[o + k] = (data[p + k]! + data[q + k]!) / 2;
    const long = Math.sqrt(data[o + 3]! ** 2 + data[o + 4]! ** 2 + data[o + 5]! ** 2);
    for (let k = 3; k < 6; k++) data[o + k]! /= long;
    data[o + FINE] = this.outAt(this.count);
    if (this.rough) data[o + COARSE] = data[o + FINE]!;
    return this.count++;
  }

  private long2(a: number, b: number): number {
    const { data } = this.corners;
    const [p, q] = [a * WIDTH, b * WIDTH];
    return (data[p]! - data[q]!) ** 2 + (data[p + 1]! - data[q + 1]!) ** 2 + (data[p + 2]! - data[q + 2]!) ** 2;
  }

  /** Splits every edge that is longer than `edge`, again and again. That goes by its ends alone, so the triangles on both sides of it agree. */
  split(edge: number): void {
    const halves = new Map<number, number>();
    /** The corner in the middle of an edge, or -1 if that is short enough. */
    const half = (a: number, b: number): number => {
      if (this.long2(a, b) <= edge * edge) return -1;
      const key = a < b ? a * 2097152 + b : b * 2097152 + a;
      let m = halves.get(key);
      if (m === undefined) halves.set(key, (m = a < b ? this.halfway(a, b) : this.halfway(b, a)));
      return m;
    };
    let [list, own] = [this.triangles, this.inside];
    const [done, doneOwn]: [number[], number[]] = [[], []];
    while (list.length) {
      const next: number[] = [];
      const nextOwn: number[] = [];
      for (let t = 0; t < list.length; t += 3) {
        let [a, b, c] = [list[t]!, list[t + 1]!, list[t + 2]!];
        const mine = own[t / 3]!;
        let [p, q, r] = [half(a, b), half(b, c), half(c, a)];
        const splits = +(p >= 0) + +(q >= 0) + +(r >= 0);
        if (!splits) {
          done.push(a, b, c);
          doneOwn.push(mine);
          continue;
        }
        if (splits === 3) {
          next.push(a, p, r, p, b, q, r, q, c, p, q, r);
          nextOwn.push(mine, mine, mine, mine);
          continue;
        }
        // turn the triangle until ab is the one edge to split, or the one that stays
        while (splits === 1 ? p < 0 : p >= 0) [a, b, c, p, q, r] = [b, c, a, q, r, p];
        if (splits === 1) {
          next.push(a, p, c, p, b, c);
          nextOwn.push(mine, mine);
        } else {
          next.push(r, q, c);
          if (this.long2(a, q) < this.long2(b, r)) next.push(a, b, q, a, q, r);
          else next.push(a, b, r, b, q, r);
          nextOwn.push(mine, mine, mine);
        }
      }
      [list, own] = [next, nextOwn];
    }
    this.triangles = done;
    this.inside = doneOwn;
    this.rough = false;
  }

  /** Notes how the coarse level looks. Corners that are put in between later on lie on it. */
  settle(): void {
    const [facing, cracks] = [this.facing(), this.cracks()];
    const { data } = this.corners;
    for (let k = 0; k < this.count; k++) {
      const long = Math.hypot(facing[k * 3]!, facing[k * 3 + 1]!, facing[k * 3 + 2]!) || 1;
      for (let q = 0; q < 3; q++) data[k * WIDTH + COARSE_NORMAL + q] = facing[k * 3 + q]! / long;
      data[k * WIDTH + COARSE_CRACK] = cracks[k]!;
    }
  }

  /** Of the surface of the map under the skin, square metres. */
  area(): number {
    const { triangles } = this;
    const { data } = this.corners;
    let sum = 0;
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [triangles[t]! * WIDTH, triangles[t + 1]! * WIDTH, triangles[t + 2]! * WIDTH];
      const [ux, uy, uz] = [data[b]! - data[a]!, data[b + 1]! - data[a + 1]!, data[b + 2]! - data[a + 2]!];
      const [vx, vy, vz] = [data[c]! - data[a]!, data[c + 1]! - data[a + 1]!, data[c + 2]! - data[a + 2]!];
      sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    return sum;
  }

  finish(coarse: number[], coarseInside: number[]): CragMesh | null {
    const { triangles, inside, count, plot } = this;
    const { data } = this.corners;
    const facing = this.facing();
    const cracks = this.cracks();
    // what lies under the ground with all its corners is never seen
    const seen = (list: number[], own: number[], how: number): number[] => {
      const kept: number[] = [];
      const out = (k: number) => data[list[k]! * WIDTH + how]!;
      for (let t = 0; t < list.length; t += 3) if (own[t / 3] && Math.max(out(t), out(t + 1), out(t + 2)) > 0) kept.push(list[t]!, list[t + 1]!, list[t + 2]!);
      return kept;
    };
    const fine = seen(triangles, inside, FINE);
    const rough = seen(coarse, coarseInside, COARSE);
    if (!fine.length) return null;
    const number = new Int32Array(count).fill(-1);
    for (const k of fine) number[k] = 0;
    for (const k of rough) number[k] = 0;
    let kept = 0;
    let [low, high] = [Infinity, -Infinity];
    for (let k = 0; k < count; k++) {
      if (number[k]! < 0) continue;
      number[k] = kept++;
      low = Math.min(low, data[k * WIDTH + 1]!);
      high = Math.max(high, data[k * WIDTH + 1]!);
    }
    const middle = Math.round((low + high) / 2);
    const base = new Int16Array(kept * 4);
    const face = new Int8Array(kept * 4);
    const normal = new Int8Array(kept * 4);
    const rougher = new Int8Array(kept * 4);
    const half = plot.cells / 2;
    const [cx, cz] = [(plot.quarter & 1) * half, (plot.quarter >> 1) * half];
    const share = (v: number) => Math.round(Math.min(1, Math.max(-1, v)) * 127);
    for (let k = 0; k < count; k++) {
      const v = number[k]! * 4;
      if (v < 0) continue;
      const o = k * WIDTH;
      base[v] = Math.round((data[o]! - cx) / STEP);
      base[v + 1] = Math.round((data[o + 1]! - middle) / STEP);
      base[v + 2] = Math.round((data[o + 2]! - cz) / STEP);
      base[v + 3] = Math.round(data[o + FINE]! / STEP);
      face[v] = share(data[o + 3]!);
      face[v + 1] = share(data[o + 5]!);
      face[v + 2] = share(data[o + COARSE]! / OUT);
      face[v + 3] = share(data[o + SKY]!);
      const long = Math.hypot(facing[k * 3]!, facing[k * 3 + 1]!, facing[k * 3 + 2]!) || 1;
      for (let q = 0; q < 3; q++) normal[v + q] = share(facing[k * 3 + q]! / long);
      normal[v + 3] = share(cracks[k]! / CRACKS.deep);
      for (let q = 0; q < 3; q++) rougher[v + q] = share(data[o + COARSE_NORMAL + q]!);
      rougher[v + 3] = share(data[o + COARSE_CRACK]! / CRACKS.deep);
    }
    const index = new (kept > 65535 ? Uint32Array : Uint16Array)(fine.length + rough.length);
    fine.forEach((k, at) => (index[at] = number[k]!));
    rough.forEach((k, at) => (index[fine.length + at] = number[k]!));
    return { base, face, normal, coarse: rougher, index, fineCount: fine.length, middle, low: low - SUNK, high: high + OUT };
  }

  /** The way in which the rock faces at every corner: the average of the triangles around it, larger ones counting more. */
  private facing(): Float32Array {
    const { triangles, count } = this;
    const { data } = this.corners;
    const place = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) for (let q = 0; q < 3; q++) place[k * 3 + q] = data[k * WIDTH + q]! + data[k * WIDTH + 3 + q]! * data[k * WIDTH + FINE]!;
    const sum = new Float32Array(count * 3);
    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t]! * 3;
      const b = triangles[t + 1]! * 3;
      const c = triangles[t + 2]! * 3;
      const ux = place[b]! - place[a]!, uy = place[b + 1]! - place[a + 1]!, uz = place[b + 2]! - place[a + 2]!;
      const vx = place[c]! - place[a]!, vy = place[c + 1]! - place[a + 1]!, vz = place[c + 2]! - place[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      sum[a]! += nx; sum[a + 1]! += ny; sum[a + 2]! += nz;
      sum[b]! += nx; sum[b + 1]! += ny; sum[b + 2]! += nz;
      sum[c]! += nx; sum[c + 1]! += ny; sum[c + 2]! += nz;
    }
    return sum;
  }

  /** How much deeper than its surroundings every corner lies, metres. */
  private cracks(): Float32Array {
    const { triangles, count } = this;
    const { data } = this.corners;
    const out = Float32Array.from({ length: count }, (_, k) => data[k * WIDTH + FINE]!);
    const even = out.slice();
    const sum = new Float32Array(count);
    const n = new Uint16Array(count);
    for (let round = 0; round < CRACKS.rounds; round++) {
      sum.fill(0);
      n.fill(0);
      for (let t = 0; t < triangles.length; t += 3) {
        const a = triangles[t]!, b = triangles[t + 1]!, c = triangles[t + 2]!;
        sum[a]! += even[b]! + even[c]!;
        sum[b]! += even[c]! + even[a]!;
        sum[c]! += even[a]! + even[b]!;
        n[a]! += 2; n[b]! += 2; n[c]! += 2;
      }
      for (let k = 0; k < count; k++) if (n[k]) even[k] = 0.4 * even[k]! + (0.6 * sum[k]!) / n[k]!;
    }
    for (let k = 0; k < count; k++) even[k]! -= out[k]!;
    return even;
  }
}
