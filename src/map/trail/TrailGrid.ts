/**
 * The net of a trail: its path, the relief on it and the strip that joins it to the land, at the corners of cells of 20 cm. What is drawn (world/trails), what is solid (physics/StaticColliders.ts) and what
 * Ground.ts answers are the triangles of this net. It is made in pieces, when somebody first asks for a place on one.
 *
 * Rows cross the trail, columns run along it. In the middle the columns lie at fixed distances, so that a rut keeps its edges; further out they follow the edge of the trail, which may be wide here and narrow
 * there. Their number never changes, so no corner of one row lies on an edge of the next.
 */
import { lerp, smoothstep } from '../../core/math';
import type { GroundHeight } from '../../world/road/verge';
import type { Byway } from '../Byway';
import type { RoadPoint } from '../RoadPath';
import { LIFT, vergeHeight } from '../vergeShape';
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
/**
 * Where a trail does not come back to a road, the land is sunk under its end as it is under all of it, and comes up again within two metres. So the net runs straight on there by so many rows. It goes over into the
 * land on the way, in so many metres, and its last row dives under that.
 */
const BEYOND = 12;
const RUNS_ON = (BEYOND - 1) * ROW;
/** Grass stands where so much is left of it, as a share. */
const GRASSY = 0.45;
/** A piece is made in steps of so many rows by those who have little time. */
const STEP = 10;

export interface TrailPiece {
  readonly index: number;
  /** Where it begins, metres along the trail, and how many cells it is long: fewer than ROWS in the last piece. */
  readonly s0: number; readonly rows: number;
  /** A place near its middle on the map, from which x and z are counted. */
  readonly origin: { x: number; z: number };
  /** (rows + 1) * COLUMNS corners: place, metres from the middle of the trail, height, and height of the smooth path there. */
  readonly x: Float32Array; readonly z: Float32Array; readonly d: Float32Array; readonly y: Float32Array; readonly plain: Float32Array;
  readonly rock: Float32Array; readonly loose: Float32Array; readonly worn: Float32Array; readonly leaves: Float32Array; readonly grown: Float32Array; readonly damp: Float32Array;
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

/** The strip beside a trail at a place `past` metres beyond the edge: vergeHeight() in vergeShape.ts takes these, and on top of that comes how rough it is. */
export interface Strip { past: number; inner: number; outer: number; reach: number; rough: number }

/**
 * To the next 1,024th of a metre. The graphics card adds up places from the corner of a tile of land, in 32 bits: with such numbers two pieces on two tiles have their common corners at the same place to the
 * last bit, and no light shines through between them.
 */
export const snap = (v: number): number => Math.round(v * 1024) / 1024;

const relief: Relief = { high: 0, rock: 0, loose: 0, worn: 0, leaves: 0, grown: 0, damp: 0, grass: 0 };
const p = {} as RoadPoint;
const end = {} as RoadPoint;
const corner = { x: 0, y: 0, z: 0 };

export class TrailGrid {
  private readonly pieces = new Map<number, TrailPiece>();
  /** Cells from its beginning to its end, and pieces that they make. All who go along the net count with these: with the length of the trail alone, whatever that is, some piece might have no cells. */
  readonly rows: number;
  readonly count: number;
  /** Metres from its beginning to its end. */
  readonly length: number;

  /** `land` is the height of the bare ground as it is drawn close to the camera, or null where it has not arrived. */
  constructor(readonly path: Byway, readonly relief: TrailRelief, private readonly land: GroundHeight) {
    this.rows = Math.round(path.length / ROW) + (path.returns ? 0 : BEYOND);
    this.count = Math.ceil(this.rows / ROWS);
    this.length = path.returns ? path.length : this.rows * ROW;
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
    const rows = Math.min(ROWS, this.rows - index * ROWS);
    const n = (rows + 1) * COLUMNS;
    path.at(s0 + (rows * ROW) / 2, p);
    const numbers = () => new Float32Array(n);
    const piece: TrailPiece = {
      index, s0, rows, origin: { x: Math.round(p.x), z: Math.round(p.z) }, landed: true,
      x: numbers(), z: numbers(), d: numbers(), y: numbers(), plain: numbers(), rock: numbers(), loose: numbers(), worn: numbers(), leaves: numbers(), grown: numbers(), damp: numbers(), past: numbers(),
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
    const on = Math.min(piece.s0 + r * ROW, this.length);
    const s = Math.min(on, path.length), beyondEnd = on - s;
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
        let px = snap(x - tz * d), pz = snap(z + tx * d);
        this.relief.at(on, d, edge, least, relief);
        let high: number;
        if (!beyond) high = path.height(s, d);
        else {
          const ground = this.land(px, pz);
          if (ground === null) piece.landed = false;
          high = vergeHeight(rim, outer, beyond, verge, ground ?? outer);
        }
        if (beyondEnd) {
          corner.x = px; corner.y = high; corner.z = pz;
          if (!this.runOn(corner, beyondEnd)) piece.landed = false;
          ({ x: px, y: high, z: pz } = corner);
        }
        if (c === SIDE) high -= DIVE;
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
        piece.damp[k] = relief.damp;
        piece.past[k] = a - edge;
        if (beyondEnd) piece.past[k] = Math.max(a - edge, beyondEnd);
      }
    }
  }

  /** Moves a corner that lies across the end of the path straight on by so many metres, where its height goes over into that of the land. Returns false if that has not arrived. */
  runOn(at: { x: number; y: number; z: number }, metres: number, land = this.land): boolean {
    const { tx, tz } = this.path.at(this.path.length, end);
    const all = Math.max(metres, RUNS_ON);
    const there = land(at.x + tx * all, at.z + tz * all);
    at.x = snap(at.x + tx * metres);
    at.z = snap(at.z + tz * metres);
    const here = land(at.x, at.z);
    if (there === null || here === null) return false;
    at.y = Math.max(lerp(at.y, there + LIFT, smoothstep(0, RUNS_ON, metres)), here + LIFT); // never under the land, and not down into it where it is still sunk
    if (metres > this.length - this.path.length - ROW / 2) at.y -= DIVE;
    return true;
  }

  /** Height of the ground where grass has been left standing between the wheel tracks, or null where it has not. Reckoned for the place alone, so that nobody has to make a piece of the net for a blade of grass. */
  grass(s: number, d: number): number | null {
    const { path } = this;
    const { high, grown } = this.relief.at(s, d, path.edge(s, d), Math.min(path.edge(s, -1), path.edge(s, 1)), relief);
    return grown > GRASSY ? path.height(s, d) + high : null;
  }

  /** For a plant beside the trail: what it takes to know how high the strip lies there on which it stands. False where there is none. Reckoned for the place alone as well. */
  beside(s: number, d: number, out: Strip): boolean {
    const { path } = this;
    const edge = path.edge(s, d);
    const past = Math.abs(d) - edge;
    if (past < 0 || past >= path.verge) return false;
    out.past = past;
    out.reach = path.verge;
    out.inner = path.height(s, Math.sign(d) * edge);
    out.outer = path.value(d < 0 ? 'verge_l' : 'verge_r', s);
    out.rough = this.relief.at(s, d, edge, Math.min(path.edge(s, -1), path.edge(s, 1)), relief).high;
    return true;
  }

  /** Height and rise of the net at a place of the trail, and what lies there. Null beyond the net. */
  sample(s: number, d: number, out: TrailSpot): TrailSpot | null {
    if (s > this.length) return null; // which may be longer than the trail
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
