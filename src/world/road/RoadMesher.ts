/**
 * Turns the road path into triangles, for drawing and for the physics engine. No Three.js here.
 *
 * A strip is a grid: rows cross the road, columns run along it. From the centre outwards each side has
 * the lane, the shoulder or pullout, and the verge, which carries the gravel down to the landscape.
 *
 * tools/map sinks the terrain 0.4 m below the road and brings it back up about 0.8 m beyond the gravel,
 * so the verge has to cover that trench. Bridges have no verge: the deck simply ends at its edge.
 */
import type { RoadPath, RoadPoint } from '../../map/RoadPath';
import { deckDistance } from './decks';
import { layOnGround, vergeSurface, type GroundHeight } from './verge';

export interface RoadStrip {
  /** Map position that vertex positions are relative to. */
  origin: { x: number; y: number; z: number };
  position: Float32Array;
  normal: Float32Array;
  /** Per vertex: d (metres right of centre), s - s0, distance to asphalt edge, distance to gravel edge (this side). */
  road: Float32Array;
  /** Per vertex: bridge deck 0 or 1, paved pullout 0..1, metres past the gravel, metres onto a deck (negative before it). */
  flags: Float32Array;
  /** Per vertex: direction of travel in map x and z, and s0. */
  along: Float32Array;
  index: Uint16Array;
  /** Vertices per cross-section. */
  across: number;
}

/** How the outer edge of a strip meets the landscape. */
export interface VergeFit {
  /** The ground as drawn. With it the verge lies on the real terrain; without, on the road's own edge data. */
  ground?: GroundHeight;
  /** Metres the outer edge dives below the edge data, so it never floats over the coarser terrain drawn far away. */
  dive?: number;
}

export interface Column {
  side: -1 | 1;
  part: 'lane' | 'paved' | 'gravel' | 'verge';
  /** Fraction of the way across the part. A verge column past 1 lies beyond the stored edge height. */
  t: number;
}

/** One side of the road at one place: distances from the centre line, then heights. */
export interface Rim {
  paved: number; gravel: number; hard: number;
  /** Height at the edge of the gravel and `road.verge` metres beyond it. */
  edge: number; outer: number;
}

/** The strip's points while it is being built, `EXTRA` rows beyond each end included. */
export interface Grid { rows: number; x: Float64Array; y: Float64Array; z: Float64Array; d: Float64Array; deck: Float64Array }
/**
 * Neighbouring strips must agree on their shared row to the last digit, or a line of light shows. Its slope
 * depends on the next row, and laying that on the ground depends on the one after, so both look two rows ahead.
 */
const EXTRA = 2;

/** Left to right across the road. Only the verge differs between strips. */
function columns(verge: number[]): Column[] {
  const half: Omit<Column, 'side'>[] = [
    { part: 'lane', t: 0.55 }, { part: 'paved', t: 1 }, { part: 'gravel', t: 0.5 }, { part: 'gravel', t: 1 },
    ...verge.map((t) => ({ part: 'verge' as const, t })),
  ];
  return [
    ...half.toReversed().map((c) => ({ ...c, side: -1 as const })),
    { side: 1, part: 'lane', t: 0 },
    ...half.map((c) => ({ ...c, side: 1 as const })),
  ];
}
const PLAIN = columns([0.45, 1]);
const DRAPED = columns([0.2, 0.45, 0.7, 0.9, 1.1, 1.3]);

export function buildRoadStrip(road: RoadPath, s0: number, s1: number, step: number, fit: VergeFit = {}): RoadStrip {
  const cols = fit.ground ? DRAPED : PLAIN;
  const across = cols.length;
  const rows = Math.max(2, Math.round((s1 - s0) / step) + 1);
  const count = rows * across;
  const mid = road.at((s0 + s1) / 2, {} as RoadPoint);
  const strip: RoadStrip = {
    origin: { x: Math.round(mid.x), y: 0, z: Math.round(mid.z) }, across,
    position: new Float32Array(count * 3), normal: new Float32Array(count * 3), road: new Float32Array(count * 4),
    flags: new Float32Array(count * 4), along: new Float32Array(count * 3), index: new Uint16Array(0),
  };
  const all = (rows + 2 * EXTRA) * across;
  const grid: Grid = {
    rows: rows + 2 * EXTRA, x: new Float64Array(all), y: new Float64Array(all), z: new Float64Array(all), d: new Float64Array(all),
    deck: new Float64Array(rows + 2 * EXTRA),
  };
  const grade = new Float64Array(rows);
  const p = {} as RoadPoint;
  for (let r = -EXTRA; r < rows + EXTRA; r++) {
    const s = r === rows - 1 ? s1 : s0 + ((s1 - s0) * r) / (rows - 1);
    const onDeck = (grid.deck[r + EXTRA] = deckDistance(road, s));
    const left = rimAt(road, s, -1);
    const right = rimAt(road, s, 1);
    road.at(s, p);
    for (let c = 0; c < across; c++) {
      const col = cols[c]!;
      const rim = col.side < 0 ? left : right;
      const d = col.side * columnOffset(col, rim, road.verge);
      const x = p.x - p.tz * d;
      const z = p.z + p.tx * d;
      const g = (r + EXTRA) * across + c;
      grid.d[g] = d;
      grid.x[g] = x;
      grid.z[g] = z;
      grid.y[g] = col.part === 'verge' ? vergeSurface(rim, col.t * road.verge, road.verge, onDeck > 0, fit, x, z) : road.height(s, d);
      if (r < 0 || r >= rows) continue;
      const v = r * across + c;
      put4(strip.road, v, d, s - s0, rim.paved, rim.gravel);
      put4(strip.flags, v, onDeck >= 0 ? 1 : 0, rim.hard, Math.max(0, Math.abs(d) - rim.gravel), onDeck);
      put3(strip.along, v, p.tx, p.tz, s0);
      grade[r] = p.grade;
    }
  }
  if (fit.ground) layOnGround(grid, cols, fit.ground);
  for (let v = 0, g = EXTRA * across; v < count; v++, g++) {
    put3(strip.position, v, grid.x[g]! - strip.origin.x, grid.y[g]!, grid.z[g]! - strip.origin.z);
  }
  fillNormals(strip, cols, grid, grade, (s1 - s0) / (rows - 1));
  strip.index = triangles(cols, grid);
  return strip;
}

function rimAt(road: RoadPath, s: number, side: -1 | 1): Rim {
  const left = side < 0;
  const paved = road.value(left ? 'paved_l' : 'paved_r', s);
  const gravel = Math.max(paved, road.value(left ? 'gravel_l' : 'gravel_r', s));
  return {
    paved, gravel, hard: road.value(left ? 'hard_l' : 'hard_r', s),
    edge: road.height(s, side * gravel), outer: road.value(left ? 'verge_l' : 'verge_r', s),
  };
}

function columnOffset(col: Column, rim: Rim, verge: number): number {
  if (col.part === 'lane') return rim.paved * col.t;
  if (col.part === 'paved') return rim.paved;
  if (col.part === 'gravel') return rim.paved + (rim.gravel - rim.paved) * col.t;
  return rim.gravel + verge * col.t;
}

/** Two triangles per grid cell, facing up. Along a bridge the verge has none. */
function triangles(cols: Column[], grid: Grid): Uint16Array {
  const across = cols.length;
  const rows = grid.rows - 2 * EXTRA;
  const index = new Uint16Array((rows - 1) * (across - 1) * 6);
  let q = 0;
  for (let r = 0; r < rows - 1; r++) {
    const bridge = grid.deck[r + EXTRA]! > 0 && grid.deck[r + EXTRA + 1]! > 0;
    for (let c = 0; c < across - 1; c++) {
      if (bridge && (cols[c]!.part === 'verge' || cols[c + 1]!.part === 'verge')) continue;
      const a = r * across + c;
      const b = a + 1;
      const d = a + across;
      const e = d + 1;
      // the right-hand side of travel is +c, so (a, b, d) faces up
      index[q++] = a; index[q++] = b; index[q++] = d;
      index[q++] = b; index[q++] = e; index[q++] = d;
    }
  }
  return index.slice(0, q);
}

/** Smooth normals from the slopes along and across the grid. */
function fillNormals(strip: RoadStrip, cols: Column[], grid: Grid, grade: Float64Array, step: number): void {
  const { across, along } = strip;
  for (let r = 0; r < grade.length; r++) {
    const onDeck = grid.deck[r + EXTRA]! > 0;
    for (let c = 0; c < across; c++) {
      const v = r * across + c;
      const g = v + EXTRA * across;
      const verge = cols[c]!.part === 'verge';
      // a deck ends sharply at its edge; elsewhere the slope rolls over into the verge
      const joins = (n: number) => n >= 0 && n < across && (!onDeck || verge === (cols[n]!.part === 'verge'));
      const lo = joins(c - 1) ? g - 1 : g;
      const hi = joins(c + 1) ? g + 1 : g;
      const width = grid.d[hi]! - grid.d[lo]!;
      const side = width > 1e-3 ? (grid.y[hi]! - grid.y[lo]!) / width : 0;
      const ahead = verge ? (grid.y[g + across]! - grid.y[g - across]!) / (2 * step) : grade[r]!;
      // the right-hand vector is (-tz, tx): the surface rises by `side` along it and by `ahead` along (tx, tz)
      const tx = along[v * 3]!;
      const tz = along[v * 3 + 1]!;
      const nx = side * tz - ahead * tx;
      const nz = -side * tx - ahead * tz;
      const len = Math.hypot(nx, 1, nz);
      put3(strip.normal, v, nx / len, 1 / len, nz / len);
    }
  }
}

function put3(a: Float32Array, i: number, x: number, y: number, z: number): void {
  a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
}
function put4(a: Float32Array, i: number, x: number, y: number, z: number, w: number): void {
  a[i * 4] = x; a[i * 4 + 1] = y; a[i * 4 + 2] = z; a[i * 4 + 3] = w;
}
