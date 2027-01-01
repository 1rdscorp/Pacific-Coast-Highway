/**
 * The net of a trail: its path, the relief on it and the strip that joins it to the land, at the corners of cells of 20 cm. What is drawn (world/trails), what is solid (physics/StaticColliders.ts) and what
 * Ground.ts answers are the triangles of this net. It is made in pieces, when somebody first asks for a place on one.
 *
 * Rows cross the trail, columns run along it. In the middle the columns lie at fixed distances, so that a rut keeps its edges; further out they follow the edge of the trail, which may be wide here and narrow
 * there. Their number never changes, so no corner of one row lies on an edge of the next.
 */
import type { GroundHeight } from '../../world/road/verge';
import type { Byway } from '../Byway';
import type { RoadPoint } from '../RoadPath';
import { vergeHeight } from '../vergeShape';
import type { Relief } from './obstacles';
import type { TrailRelief } from './relief';

/** Metres between two rows, and rows in a piece: 16 m. */
export const ROW = 0.2;
export const ROWS = 80;
export const PIECE = ROW * ROWS;
/** Metres between the columns in the middle, and how many there are on each side. The edge of a trail must lie further out than these everywhere. */
const COLUMN = 0.2;
const CORE = 8;
export const NARROWEST = COLUMN * CORE + 0.1;
/** Columns from there to the edge, and on the strip beyond it, as shares of `verge`. */
const OUTER = 4;
const VERGE = [0.2, 0.45, 0.7, 0.9, 1.1, 1.3] as const;
/** Columns on each side of the one in the middle, and in all. */
export const SIDE = CORE + OUTER + VERGE.length;
export const COLUMNS = 2 * SIDE + 1;
/** The last column dives so far under the land, metres. */
const DIVE = 0.06;
/** Grass stands where so much is left of it, as a share. */
const GRASSY = 0.45;
/** A piece is made in steps of so many rows by those who have little time. */
const STEP = 10;

export interface TrailPiece {
  readonly index: number;
  /** Where it begins, metres along the trail, and how many cells it is long: fewer than ROWS at the end of the trail. */
  readonly s0: number; readonly rows: number;
  /** A place near its middle on the map, from which x and z are counted. */
  readonly origin: { x: number; z: number };
  /** (rows + 1) * COLUMNS corners: place, metres from the middle of the trail, height, and height of the smooth path there. */
  readonly x: Float32Array; readonly z: Float32Array; readonly d: Float32Array; readonly y: Float32Array; readonly plain: Float32Array;
  readonly rock: Float32Array; readonly loose: Float32Array; readonly worn: Float32Array; readonly leaves: Float32Array; readonly grown: Float32Array;
  /** Metres beyond the edge, less than 0 on the trail. */
  readonly past: Float32Array;
  /** The land was there when it was made. Else the strip beside it is only a guess. */
  landed: boolean;
}

/** What the net says about a place. */
export interface TrailSpot {
  height: number;
  /** Rise per metre along the trail and to its right. */
  along: number; across: number;
  rock: number; loose: number; grown: number;
  past: number;
}

/**
 * To the next 1,024th of a metre. The graphics card adds up places from the corner of a tile of land, in 32 bits: with such numbers two pieces on two tiles have their common corners at the same place to the
 * last bit, and no light shines through between them.
 */
export const snap = (v: number): number => Math.round(v * 1024) / 1024;

const relief: Relief = { high: 0, rock: 0, loose: 0, worn: 0, leaves: 0, grown: 0, grass: 0 };
const p = {} as RoadPoint;

export class TrailGrid {
  private readonly pieces = new Map<number, TrailPiece>();
  readonly count: number;

  /** `land` is the height of the bare ground as it is drawn close to the camera, or null where it has not arrived. */
  constructor(readonly path: Byway, readonly relief: TrailRelief, private readonly land: GroundHeight) {
    this.count = Math.ceil(path.length / PIECE - 1e-6);
  }

  /** Makes it if nobody has asked for it yet, which takes two to five milliseconds. */
  piece(index: number): TrailPiece {
    const known = this.pieces.get(index);
    if (known) return known;
    for (const step of this.lay(index)) void step;
    return this.pieces.get(index)!;
  }

  /** The same in steps of half a millisecond, for whoever has little time per frame. */
  *lay(index: number): Generator<void> {
    if (this.pieces.has(index)) return;
    const s0 = index * PIECE;
    const { path } = this;
    const rows = Math.min(ROWS, Math.round((path.length - s0) / ROW));
    const n = (rows + 1) * COLUMNS;
    path.at(s0 + (rows * ROW) / 2, p);
    const numbers = () => new Float32Array(n);
    const piece: TrailPiece = {
      index, s0, rows, origin: { x: Math.round(p.x), z: Math.round(p.z) }, landed: true,
      x: numbers(), z: numbers(), d: numbers(), y: numbers(), plain: numbers(), rock: numbers(), loose: numbers(), worn: numbers(), leaves: numbers(), grown: numbers(), past: numbers(),
    };
    for (let r = 0; r <= rows; r++) {
      this.row(piece, r);
      if (r % STEP === STEP - 1) yield;
    }
    if (!this.pieces.has(index)) this.pieces.set(index, piece); // somebody in a hurry may have made it meanwhile
  }

  /** The piece if it is there. Whoever has made something of an older one sees that it is another one. */
  known(index: number): TrailPiece | undefined { return this.pieces.get(index); }
  forget(index: number): void { this.pieces.delete(index); }

  /** Land has arrived in a square of the map: pieces that had to guess are made anew. */
  landAt(x0: number, z0: number, size: number): void {
    for (const { index, landed, origin: { x, z } } of this.pieces.values()) {
      if (!landed && x > x0 - PIECE && x < x0 + size + PIECE && z > z0 - PIECE && z < z0 + size + PIECE) this.pieces.delete(index);
    }
  }

  private row(piece: TrailPiece, r: number): void {
    const { path } = this;
    const { verge } = path;
    const s = Math.min(piece.s0 + r * ROW, path.length);
    path.at(s, p);
    const { x, z, tx, tz } = p;
    const least = Math.min(path.edge(s, -1), path.edge(s, 1));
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
        const px = snap(x - tz * d), pz = snap(z + tx * d);
        this.relief.at(s, d, edge, least, relief);
        let high: number;
        if (!beyond) high = path.height(s, d);
        else {
          const ground = this.land(px, pz);
          if (ground === null) piece.landed = false;
          high = vergeHeight(rim, outer, beyond, verge, ground ?? outer);
          if (c === SIDE) high -= DIVE;
        }
        piece.x[k] = px - piece.origin.x;
        piece.z[k] = pz - piece.origin.z;
        piece.d[k] = d;
        piece.plain[k] = high;
        piece.y[k] = high + relief.high;
        piece.rock[k] = relief.rock;
        piece.loose[k] = relief.loose;
        piece.worn[k] = relief.worn;
        piece.leaves[k] = relief.leaves;
        piece.grown[k] = relief.grown;
        piece.past[k] = a - edge;
      }
    }
  }

  /** Height of the ground where grass has been left standing between the wheel tracks, or null where it has not. Reckoned for the place alone, so that nobody has to make a piece of the net for a blade of grass. */
  grass(s: number, d: number): number | null {
    const { path } = this;
    const { high, grown } = this.relief.at(s, d, path.edge(s, d), Math.min(path.edge(s, -1), path.edge(s, 1)), relief);
    return grown > GRASSY ? path.height(s, d) + high : null;
  }

  /** Height and rise of the net at a place of the trail, and what lies there. Null beyond the net. */
  sample(s: number, d: number, out: TrailSpot): TrailSpot | null {
    const index = Math.min(Math.max(Math.floor(s / PIECE), 0), this.count - 1);
    const piece = this.pieces.get(index) ?? this.piece(index);
    const row = (s - piece.s0) / ROW;
    const r = Math.min(Math.max(Math.floor(row), 0), piece.rows - 1);
    const t = row - r;
    const first = r * COLUMNS;
    // the column to the left of the place: reckoned in the middle, looked for further out
    let c = SIDE + Math.floor(d / COLUMN);
    if (Math.abs(c + 0.5 - SIDE) > CORE) {
      c = d < 0 ? 0 : SIDE + CORE;
      if (d < across(piece, first, t)) return null;
      while (c < COLUMNS - 1 && across(piece, first + c + 1, t) < d) c++;
      if (c >= COLUMNS - 1) return null;
    }
    const left = across(piece, first + c, t);
    const wide = across(piece, first + c + 1, t) - left;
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

/** Metres from the middle of the trail to a column, between two rows. */
const across = ({ d }: TrailPiece, corner: number, t: number): number => d[corner]! + (d[corner + COLUMNS]! - d[corner]!) * t;

/** Triangles of the rows `from` to `to` of a piece, facing up. */
export function netIndices(from: number, to: number): Uint16Array {
  const out = new Uint16Array((to - from) * (COLUMNS - 1) * 6);
  let q = 0;
  for (let r = from; r < to; r++) {
    for (let c = 0; c + 1 < COLUMNS; c++) {
      const a = r * COLUMNS + c, b = a + 1, e = a + COLUMNS, f = e + 1;
      out[q++] = a; out[q++] = b; out[q++] = e;
      out[q++] = b; out[q++] = f; out[q++] = e;
    }
  }
  return out;
}
