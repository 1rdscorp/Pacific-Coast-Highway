/** The grid all tiles share, and thinning out a tile's vertex data for Low. */
import * as THREE from 'three';
import { AROUND } from '../../map/openness';
import { gridIndices, gridLayout, type TileAttributes } from '../../map/tileMesh';

/** Vertex data of one tile as it is drawn. */
export interface TileShape {
  attributes: TileAttributes;
  /** Metres between vertices. */
  spacing: number;
  /** The grid those vertices belong to. */
  grid: TileGrid;
}

/** Grid data that is the same for every tile with that many vertices, uploaded once. */
export class TileGrid {
  private static readonly made = new Map<number, TileGrid>();
  readonly position: THREE.BufferAttribute;
  readonly rim: THREE.BufferAttribute;
  /** Triangles for each of the 16 combinations of quadrants: first at full detail, then thinned out for shadows. */
  readonly index: THREE.BufferAttribute[] = [];
  readonly fullCount: number[] = [];

  /**
   * `cells` is the number of squares along one side of a drawn tile. There are only two such grids in the game, and three.js offers no way of taking one off the graphics card. So
   * each is made once and kept, and when the land is built anew, as after a change of the picture quality, it finds them there.
   */
  static of(cells: number): TileGrid {
    const grid = TileGrid.made.get(cells) ?? new TileGrid(cells);
    TileGrid.made.set(cells, grid);
    return grid;
  }

  private constructor(readonly cells: number) {
    const g = gridLayout(cells);
    this.position = new THREE.BufferAttribute(g.position, 3);
    this.rim = new THREE.BufferAttribute(rimDirections(cells, g.vertexCount), 2);
    for (let mask = 0; mask < 16; mask++) {
      const full = gridIndices(cells, mask, 1);
      const thin = gridIndices(cells, mask, 2);
      const both = new Uint16Array(full.length + thin.length);
      both.set(full);
      both.set(thin, full.length);
      this.index.push(new THREE.BufferAttribute(both, 1));
      this.fullCount.push(full.length);
    }
  }
}

/** For skirt vertices the direction away from their quadrant, for all others zero. Order as in gridLayout(). */
function rimDirections(cells: number, count: number): Int8Array {
  const out = new Int8Array(count * 2);
  let k = (cells + 1) ** 2 * 2;
  for (let q = 0; q < 4; q++) {
    for (const [x, z] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      for (let t = 0; t <= cells / 2; t++) {
        out[k++] = x;
        out[k++] = z;
      }
    }
  }
  return out;
}

/**
 * Half as many vertices each way, for Low: every other height of the tile. With distance they slide onto
 * the triangles its parent draws, which are made of every other height of the parent, so levels still meet.
 *
 * `south` and `east` say which quarter of the parent this tile fills. The top level has no parent.
 */
export function halve(own: TileAttributes, parent: TileAttributes | null, cells: number, south: boolean, east: boolean): TileAttributes {
  const n = cells + 1;
  const half = cells / 2;
  const { row, col, vertexCount } = gridLayout(half);
  const height = new Int16Array(vertexCount * 2);
  const normal = new Int8Array(vertexCount * 4);
  const ground = new Uint8Array(vertexCount * 4);
  const sky = new Uint8Array(vertexCount * 4);
  const skyline = new Uint8Array(vertexCount * AROUND);
  const top = south ? half : 0;
  const left = east ? half : 0;
  for (let v = 0; v < vertexCount; v++) {
    const r = row[v]!;
    const c = col[v]!;
    const k = (r * n + c) * 2;
    for (let m = 0; m < 4; m++) {
      ground[v * 4 + m] = own.ground[k * 4 + m]!;
      sky[v * 4 + m] = own.sky[k * 4 + m]!;
    }
    for (let m = 0; m < AROUND; m++) skyline[v * AROUND + m] = own.skyline[k * AROUND + m]!;
    height[v * 2] = height[v * 2 + 1] = own.height[k * 2]!;
    for (let m = 0; m < 2; m++) normal[v * 4 + m] = normal[v * 4 + 2 + m] = own.normal[k * 4 + m]!;
    if (!parent) continue;
    // Between the vertices the parent draws, its triangles run straight along the grid lines and along the
    // north-east to south-west diagonal: take the middle of the two ends.
    const oddRow = r & 1;
    const oddCol = c & 1;
    const lean = oddRow ? oddCol : -oddCol;
    const a = (top + r - oddRow) * n + left + c + lean;
    const b = (top + r + oddRow) * n + left + c - lean;
    const metres = parent.base + ((parent.height[a * 2]! + parent.height[b * 2]!) / 2) * parent.unit;
    height[v * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round((metres - own.base) / own.unit)));
    for (let m = 0; m < 2; m++) normal[v * 4 + 2 + m] = Math.round((parent.normal[a * 4 + m]! + parent.normal[b * 4 + m]!) / 2);
  }
  return { ...own, height, normal, ground, sky, skyline };
}

/**
 * For Low, the finest level: it keeps every vertex, so banks and cuttings beside the road keep their shape, but
 * with distance it has to slide onto the thinned-out triangles its parent draws. `south` and `east` as above.
 */
export function meetThinParent(own: TileAttributes, parent: TileAttributes, cells: number, south: boolean, east: boolean): TileAttributes {
  const { at, share } = thinCorners(cells, south, east);
  const height = own.height.slice();
  const normal = own.normal.slice();
  for (let v = 0, k = 0; k < at.length; v++, k += 3) {
    const [a, b, c] = [at[k]!, at[k + 1]!, at[k + 2]!];
    const [p, q, r] = [share[k]!, share[k + 1]!, share[k + 2]!];
    const steps = p * parent.height[a * 2]! + q * parent.height[b * 2]! + r * parent.height[c * 2]!;
    height[v * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round((parent.base + steps * parent.unit - own.base) / own.unit)));
    normal[v * 4 + 2] = Math.round(p * parent.normal[a * 4]! + q * parent.normal[b * 4]! + r * parent.normal[c * 4]!);
    normal[v * 4 + 3] = Math.round(p * parent.normal[a * 4 + 1]! + q * parent.normal[b * 4 + 1]! + r * parent.normal[c * 4 + 1]!);
  }
  return { ...own, height, normal };
}

/** For every vertex of one quarter of a parent tile: the corners of the thinned-out triangle it lies on, and the share of each. */
interface Corners { at: Uint16Array; share: Float32Array }
const known = new Map<string, Corners>();

function thinCorners(cells: number, south: boolean, east: boolean): Corners {
  const key = `${cells} ${south} ${east}`;
  const hit = known.get(key);
  if (hit) return hit;
  const n = cells + 1;
  const { row, col, vertexCount } = gridLayout(cells);
  const at = new Uint16Array(vertexCount * 3);
  const share = new Float32Array(vertexCount * 3);
  for (let v = 0; v < vertexCount; v++) {
    // position on the parent's grid, the drawn cell it falls in (two samples wide), and where in that cell
    const r = (south ? cells / 2 : 0) + row[v]! / 2;
    const c = (east ? cells / 2 : 0) + col[v]! / 2;
    const r0 = Math.min(Math.floor(r / 2) * 2, cells - 2);
    const c0 = Math.min(Math.floor(c / 2) * 2, cells - 2);
    const fr = (r - r0) / 2;
    const fc = (c - c0) / 2;
    const nw = r0 * n + c0;
    const upper = fc + fr <= 1; // north-west of the diagonal
    at.set(upper ? [nw, nw + 2, nw + 2 * n] : [nw + 2 * n + 2, nw + 2 * n, nw + 2], v * 3);
    share.set(upper ? [1 - fc - fr, fc, fr] : [fc + fr - 1, 1 - fc, 1 - fr], v * 3);
  }
  const made = { at, share };
  known.set(key, made);
  return made;
}
