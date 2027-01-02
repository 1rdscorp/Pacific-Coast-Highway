/**
 * Terrain tile geometry shared by the worker (which fills it), the renderer (which draws it) and tests.
 *
 * Every tile is a grid of (cells + 1)^2 vertices split into four quadrants, so a tile can draw only
 * the quarters its finer children do not cover. Each quadrant also has a skirt: a copy of its rim that
 * hangs down and hides hairline cracks.
 *
 * Within a cell the diagonal runs from the north-east corner to the south-west corner. Physics and
 * height lookups use the same split, so wheels touch exactly what is drawn.
 */
import { AROUND, lookAround, type Storey } from './openness';

export interface GridLayout {
  cells: number;
  /** Vertices including skirts. */
  vertexCount: number;
  /** x, skirt flag (0 or 1), z per vertex; x and z run 0..1 across the tile. */
  position: Float32Array;
  /** Row and column of the grid sample each vertex copies. */
  row: Uint8Array;
  col: Uint8Array;
}

const cache = new Map<number, GridLayout>();

export function gridLayout(cells: number): GridLayout {
  const hit = cache.get(cells);
  if (hit) return hit;
  const n = cells + 1;
  const half = cells / 2;
  const skirt = 16 * (half + 1);
  const count = n * n + skirt;
  const position = new Float32Array(count * 3);
  const row = new Uint8Array(count);
  const col = new Uint8Array(count);
  let k = 0;
  const put = (r: number, c: number, down: number) => {
    position[k * 3] = c / cells;
    position[k * 3 + 1] = down;
    position[k * 3 + 2] = r / cells;
    row[k] = r;
    col[k] = c;
    k++;
  };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) put(r, c, 0);
  for (let q = 0; q < 4; q++) {
    const c0 = (q & 1) * half;
    const r0 = (q >> 1) * half;
    for (let e = 0; e < 4; e++) for (let t = 0; t <= half; t++) {
      if (e === 0) put(r0, c0 + t, 1);
      else if (e === 1) put(r0 + half, c0 + t, 1);
      else if (e === 2) put(r0 + t, c0, 1);
      else put(r0 + t, c0 + half, 1);
    }
  }
  const layout = { cells, vertexCount: count, position, row, col };
  cache.set(cells, layout);
  return layout;
}

/**
 * Triangle indices for any combination of quadrants. `mask` has one bit per quadrant:
 * 1 = north-west, 2 = north-east, 4 = south-west, 8 = south-east. `step` 2 draws every other vertex.
 */
export function gridIndices(cells: number, mask: number, step: 1 | 2 = 1): Uint16Array {
  const n = cells + 1;
  const half = cells / 2;
  const out: number[] = [];
  for (let q = 0; q < 4; q++) {
    if (!(mask & (1 << q))) continue;
    const c0 = (q & 1) * half;
    const r0 = (q >> 1) * half;
    for (let r = r0; r < r0 + half; r += step) {
      for (let c = c0; c < c0 + half; c += step) {
        const nw = r * n + c;
        const ne = nw + step;
        const sw = nw + n * step;
        const se = sw + step;
        out.push(nw, sw, ne, ne, sw, se);
      }
    }
    const rim = n * n + q * 4 * (half + 1);
    for (let e = 0; e < 4; e++) {
      for (let t = 0; t < half; t += step) {
        const top = (u: number) =>
          e === 0 ? r0 * n + c0 + u : e === 1 ? (r0 + half) * n + c0 + u : e === 2 ? (r0 + u) * n + c0 : (r0 + u) * n + c0 + half;
        const a = top(t);
        const b = top(t + step);
        const c = rim + e * (half + 1) + t;
        const d = c + step;
        if (e === 0 || e === 3) out.push(a, b, c, b, d, c);
        else out.push(a, c, b, b, c, d);
      }
    }
  }
  return Uint16Array.from(out);
}

export interface TileAttributes {
  /** Per vertex: own height and the parent level's height there, both as (height - base) / unit. */
  height: Int16Array;
  /** Per vertex, normalised bytes: own normal x, z and the parent's normal x, z. y = sqrt(1 - x^2 - z^2). */
  normal: Int8Array;
  /** Per vertex, normalised bytes: rock, sand, bare earth, green cover. */
  ground: Uint8Array;
  /** Per vertex, normalised bytes: open sky here and on the parent level, then the bulge on both, 0 in a hollow, 1/2 on level ground, 1 on a ridge. See openness.ts. */
  sky: Uint8Array;
  /** Per vertex, normalised bytes: how high the land around stands against the sky in eight directions, as the sine of the angle. */
  skyline: Uint8Array;
  base: number;
  unit: number;
  min: number;
  max: number;
}

export interface ParentHeights {
  /** (cells + 3)^2 heights of the parent tile, border included. */
  heights: Float32Array;
  spacing: number;
  /** Which quarter of the parent this tile fills. */
  east: 0 | 1;
  south: 0 | 1;
}

/** Builds the vertex data of one tile from its bordered heights. `storeys` are the tile itself and all that are known above it, finer ones first. */
export function buildTileAttributes(
  cells: number, spacing: number, heights: Float32Array, materials: Uint8Array, base: number, unit: number, parent: ParentHeights | null,
  storeys: readonly Storey[] = [{ heights, level: Math.log2(spacing), i: 0, j: 0 }],
): TileAttributes {
  const g = gridLayout(cells);
  const n = cells + 1;
  const w = cells + 3;
  const own = new Float32Array(n * n * 3); // height, nx, nz
  const far = new Float32Array(n * n * 3);
  let min = Infinity;
  let max = -Infinity;
  const slopes = (h: Float32Array, k: number, gap: number, out: Float32Array, o: number) => {
    const gx = (h[k + 1]! - h[k - 1]!) / (2 * gap);
    const gz = (h[k + w]! - h[k - w]!) / (2 * gap);
    const len = Math.hypot(gx, 1, gz);
    out[o] = h[k]!;
    out[o + 1] = -gx / len;
    out[o + 2] = -gz / len;
  };
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const o = (r * n + c) * 3;
      slopes(heights, (r + 1) * w + c + 1, spacing, own, o);
      if (own[o]! < min) min = own[o]!;
      if (own[o]! > max) max = own[o]!;
    }
  }
  if (parent) {
    const half = cells / 2;
    const m = half + 1;
    const p = new Float32Array(m * m * 3);
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < m; c++) {
        slopes(parent.heights, (r + parent.south * half + 1) * w + c + parent.east * half + 1, parent.spacing, p, (r * m + c) * 3);
      }
    }
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const a = parentBefore(r, c, m) * 3;
        const b = parentAfter(r, c, m) * 3;
        const o = (r * n + c) * 3;
        for (let k = 0; k < 3; k++) far[o + k] = (p[a + k]! + p[b + k]!) / 2;
      }
    }
  } else far.set(own);
  const v = g.vertexCount;
  const height = new Int16Array(v * 2);
  const normal = new Int8Array(v * 4);
  const ground = new Uint8Array(v * 4);
  const plane = n * n;
  for (let k = 0; k < v; k++) {
    const i = g.row[k]! * n + g.col[k]!;
    const o = i * 3;
    height[k * 2] = Math.round((own[o]! - base) / unit);
    height[k * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round((far[o]! - base) / unit)));
    normal[k * 4] = Math.round(own[o + 1]! * 127);
    normal[k * 4 + 1] = Math.round(own[o + 2]! * 127);
    normal[k * 4 + 2] = Math.round(far[o + 1]! * 127);
    normal[k * 4 + 3] = Math.round(far[o + 2]! * 127);
    for (let q = 0; q < 4; q++) ground[k * 4 + q] = materials[q * plane + i]! * 17;
  }
  return { height, normal, ground, ...openness(g, max > 0 ? storeys : null, parent), base, unit, min, max };
}

/** What the shader wants to know about open sky, for every vertex. Without storeys it is all open: the floor of the sea is as light as the water above it. */
function openness(g: GridLayout, storeys: readonly Storey[] | null, parent: ParentHeights | null): Pick<TileAttributes, 'sky' | 'skyline'> {
  const { cells, vertexCount } = g;
  const n = cells + 1;
  const points = n * n;
  const sky = new Uint8Array(vertexCount * 4);
  const skyline = new Uint8Array(vertexCount * AROUND);
  if (!storeys) {
    for (let k = 0; k < vertexCount * 4; k++) sky[k] = (k & 2) === 0 ? 255 : 128;
    return { sky, skyline };
  }
  const seen = lookAround(cells, storeys, { row: 0, column: 0, count: n });
  const m = cells / 2 + 1;
  const above = parent && storeys.length > 1 ? lookAround(cells, storeys.slice(1), { row: (parent.south * cells) / 2, column: (parent.east * cells) / 2, count: m }) : null;
  const upper = above ?? seen;
  // the grid points come first, and in the same order
  for (let r = 0, k = 0; r < n; r++) {
    for (let c = 0; c < n; c++, k++) {
      const a = above ? parentBefore(r, c, m) : k;
      const b = above ? parentAfter(r, c, m) : k;
      sky[k * 4] = seen.open[k]! * 255 + 0.5;
      sky[k * 4 + 1] = (upper.open[a]! + upper.open[b]!) * 127.5 + 0.5;
      sky[k * 4 + 2] = seen.bulge[k]! * 127.5 + 128;
      sky[k * 4 + 3] = (upper.bulge[a]! + upper.bulge[b]!) * 63.75 + 128;
    }
  }
  for (const [d, high] of seen.skyline.entries()) for (let k = 0, at = d; k < points; k++, at += AROUND) skyline[at] = high[k]! * 255 + 0.5;
  // then the lower rims, which look like the edges above them
  for (let k = points; k < vertexCount; k++) {
    const top = g.row[k]! * n + g.col[k]!;
    for (let q = 0; q < 4; q++) sky[k * 4 + q] = sky[top * 4 + q]!;
    for (let d = 0; d < AROUND; d++) skyline[k * AROUND + d] = skyline[top * AROUND + d]!;
  }
  return { sky, skyline };
}

/**
 * Where a grid point lies on the coarser grid of the parent, `m` points wide: in the middle between these two points, which are one and the same for even samples. Odd
 * ones lie on the parent's edges or on its diagonal from north-east to south-west.
 */
const parentBefore = (r: number, c: number, m: number): number => (r >> 1) * m + (c >> 1) + (r & c & 1);
const parentAfter = (r: number, c: number, m: number): number => ((r >> 1) + (r & 1)) * m + (c >> 1) + (~r & c & 1);

/** Height of the land at a place, and its rise per metre to the east and to the south. */
export interface Slope { height: number; gx: number; gz: number }

/** Height and slope inside a tile from its bordered heights. u and v are in cells from the north-west corner. */
export function sampleTile(cells: number, spacing: number, heights: Float32Array, u: number, v: number, out: Slope = { height: 0, gx: 0, gz: 0 }): Slope {
  const w = cells + 3;
  const c = Math.min(Math.max(Math.floor(u), 0), cells - 1);
  const r = Math.min(Math.max(Math.floor(v), 0), cells - 1);
  const fu = u - c;
  const fv = v - r;
  const k = (r + 1) * w + c + 1;
  const nw = heights[k]!;
  const ne = heights[k + 1]!;
  const sw = heights[k + w]!;
  const se = heights[k + w + 1]!;
  const near = fu + fv <= 1;
  out.height = near ? nw + (ne - nw) * fu + (sw - nw) * fv : se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
  out.gx = (near ? ne - nw : se - sw) / spacing;
  out.gz = (near ? sw - nw : se - ne) / spacing;
  return out;
}
