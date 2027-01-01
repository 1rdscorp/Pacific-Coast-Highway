/**
 * The net of a trail: its path, the relief on it and the strip that joins it to the land, at the corners of cells of 20 cm. It is made in pieces, when somebody first asks for a place on one.
 * What is drawn (world/trails), what is solid (physics/TrailColliders.ts) and what Ground.ts answers are the triangles of this net.
 *
 * Rows cross the trail, columns run along it. In the middle the columns lie at fixed distances, so that a rut keeps its edges; further out they follow the edge of the trail, which may be wide here and narrow there.
 */
import type { GroundHeight } from '../../world/road/verge';
import { vergeHeight } from '../vergeShape';
import type { RoadPath, RoadPoint } from '../RoadPath';
import type { Relief, TrailRelief } from './relief';

/** Metres between two rows, and rows in a piece: 16 m. */
export const ROW = 0.2;
export const ROWS = 80;
export const PIECE = ROW * ROWS;
/** Metres between the columns in the middle, and how many there are on each side. */
const COLUMN = 0.2;
const CORE = 8;
/** Columns from there to the edge, and on the strip beyond it, as shares of `verge`. */
const OUTER = 4;
const VERGE = [0.2, 0.45, 0.7, 0.9, 1.1, 1.3] as const;
const SIDE = CORE + OUTER + VERGE.length;
/** Columns in all; the one in the middle is number SIDE. */
export const COLUMNS = 2 * SIDE + 1;

export interface TrailPiece {
  index: number;
  s0: number;
  /** A place near its middle on the map, from which x and z are counted. */
  origin: { x: number; z: number };
  /** (ROWS + 1) * COLUMNS corners: place, metres from the middle of the trail, height, and height of the smooth path there. */
  x: Float32Array; z: Float32Array; d: Float32Array; y: Float32Array; plain: Float32Array;
  rock: Float32Array; loose: Float32Array; grown: Float32Array;
  /** Metres beyond the edge, less than 0 on the trail. */
  past: Float32Array;
  /** The land was there when it was made. Else the strip beside it is only a guess. */
  landed: boolean;
}

const relief: Relief = { high: 0, rock: 0, loose: 0, grown: 0 };
const p = {} as RoadPoint;

export class TrailGrid {
  private readonly pieces = new Map<number, TrailPiece>();
  readonly count: number;

  constructor(readonly path: RoadPath, readonly relief: TrailRelief, private readonly land: GroundHeight) {
    this.count = Math.ceil(path.length / PIECE - 1e-6);
  }

  /** Makes it if nobody has asked for it yet, which takes two to three milliseconds. */
  piece(index: number): TrailPiece {
    let piece = this.pieces.get(index);
    if (!piece) this.pieces.set(index, (piece = this.make(index)));
    return piece;
  }

  has(index: number): boolean { return this.pieces.has(index); }
  /** Throws away those that are further than so many pieces from number `index`. */
  keep(index: number, reach: number): void {
    for (const k of this.pieces.keys()) if (Math.abs(k - index) > reach) this.pieces.delete(k);
  }

  private make(index: number): TrailPiece {
    const n = (ROWS + 1) * COLUMNS;
    const s0 = index * PIECE;
    const { path } = this;
    path.at(s0 + PIECE / 2, p);
    const piece: TrailPiece = {
      index, s0, origin: { x: Math.round(p.x), z: Math.round(p.z) }, landed: true,
      x: new Float32Array(n), z: new Float32Array(n), d: new Float32Array(n), y: new Float32Array(n), plain: new Float32Array(n),
      rock: new Float32Array(n), loose: new Float32Array(n), grown: new Float32Array(n), past: new Float32Array(n),
    };
    for (let r = 0; r <= ROWS; r++) this.row(piece, r);
    return piece;
  }

  private row(piece: TrailPiece, r: number): void {
    const { path } = this;
    const { verge } = path;
    const s = Math.min(piece.s0 + r * ROW, path.length);
    path.at(s, p);
    const { x, z, tx, tz } = p;
    for (const side of [-1, 1] as const) {
      const edge = path.edge(s, side);
      const rim = path.height(s, side * edge);
      const outer = path.value(side < 0 ? 'verge_l' : 'verge_r', s);
      for (let c = side < 0 ? 1 : 0; c <= SIDE; c++) {
        const beyond = c > CORE + OUTER ? VERGE[c - CORE - OUTER - 1]! * verge : 0;
        const core = CORE * COLUMN;
        const a = c <= CORE ? c * COLUMN : c <= CORE + OUTER ? core + ((edge - core) * (c - CORE)) / OUTER : edge + beyond;
        const d = side * a;
        const k = r * COLUMNS + SIDE + side * c;
        const px = x - tz * d, pz = z + tx * d;
        this.relief.at(s, d, edge, relief);
        let high: number;
        if (!beyond) high = path.height(s, d);
        else {
          const ground = this.land(px, pz);
          if (ground === null) piece.landed = false;
          high = vergeHeight(rim, outer, beyond, verge, ground ?? outer);
          if (c === SIDE) high -= 0.06; // the last one dives under the land
        }
        piece.x[k] = px - piece.origin.x;
        piece.z[k] = pz - piece.origin.z;
        piece.d[k] = d;
        piece.plain[k] = high;
        piece.y[k] = high + relief.high;
        piece.rock[k] = relief.rock;
        piece.loose[k] = relief.loose;
        piece.grown[k] = relief.grown;
        piece.past[k] = a - edge;
      }
    }
  }

  /** Height and rise of the net at a place of the trail, and what lies there. Null beyond the net. */
  sample(s: number, d: number, out: TrailSpot): TrailSpot | null {
    const index = Math.min(Math.max(Math.floor(s / PIECE), 0), this.count - 1);
    const piece = this.piece(index);
    const row = (s - piece.s0) / ROW;
    const r = Math.min(Math.max(Math.floor(row), 0), ROWS - 1);
    const t = row - r;
    const first = r * COLUMNS;
    // the column to the left of the place: reckoned in the middle, looked for further out
    let c = SIDE + Math.floor(d / COLUMN);
    const at = (k: number): number => piece.d[first + k]! + (piece.d[first + k + COLUMNS]! - piece.d[first + k]!) * t;
    if (Math.abs(c + 0.5 - SIDE) > CORE) {
      c = d < 0 ? 0 : SIDE + CORE;
      if (d < at(0)) return null;
      while (c < COLUMNS - 1 && at(c + 1) < d) c++;
      if (c >= COLUMNS - 1) return null;
    }
    const left = at(c);
    const wide = at(c + 1) - left;
    const u = wide > 1e-4 ? (d - left) / wide : 0;
    const a = first + c, b = a + 1, e = a + COLUMNS, f = e + 1;
    const { y } = piece;
    if (t + u <= 1) {
      out.height = y[a]! + (y[b]! - y[a]!) * u + (y[e]! - y[a]!) * t;
      out.across = (y[b]! - y[a]!) / wide;
      out.along = (y[e]! - y[a]!) / ROW;
    } else {
      out.height = y[f]! + (y[e]! - y[f]!) * (1 - u) + (y[b]! - y[f]!) * (1 - t);
      out.across = (y[f]! - y[e]!) / wide;
      out.along = (y[f]! - y[b]!) / ROW;
    }
    const near = t > 0.5 ? (u > 0.5 ? f : e) : u > 0.5 ? b : a;
    out.rock = piece.rock[near]!;
    out.loose = piece.loose[near]!;
    out.grown = piece.grown[near]!;
    out.past = piece.past[near]!;
    return out;
  }
}

export interface TrailSpot {
  height: number;
  /** Rise per metre along the trail and to its right. */
  along: number; across: number;
  rock: number; loose: number; grown: number;
  past: number;
}

/** Triangles of rows `from` to `to` of a piece, every `step`-th row and the columns in `columns`, facing up. */
export function netIndices(from: number, to: number, step: number, columns: readonly number[]): Uint16Array {
  const out = new Uint16Array(((to - from) / step) * (columns.length - 1) * 6);
  let q = 0;
  for (let r = from; r < to; r += step) {
    for (let k = 0; k + 1 < columns.length; k++) {
      const a = r * COLUMNS + columns[k]!, b = r * COLUMNS + columns[k + 1]!;
      const e = a + step * COLUMNS, f = b + step * COLUMNS;
      out[q++] = a; out[q++] = b; out[q++] = e;
      out[q++] = b; out[q++] = f; out[q++] = e;
    }
  }
  return out;
}
/** All columns, and those of the simpler level: every second one in the middle, and some of the others. */
export const ALL_COLUMNS = Array.from({ length: COLUMNS }, (_, k) => k);
export const FEW_COLUMNS = ALL_COLUMNS.filter((k) => {
  const c = Math.abs(k - SIDE);
  return c === SIDE || c === CORE || c === CORE + OUTER || c === CORE + 2 || (c < CORE && c % 2 === 0) || c === CORE + OUTER + 2 || c === CORE + OUTER + 4;
});
