/**
 * How open a place lies: how much of the sky it sees past the land around it, whether it bulges or is a hollow, and how high the land stands in eight directions.
 * Light and shade of cliffs come from these numbers, from one metre to some ninety metres around every place.
 *
 * A tile knows only its own heights and one row of its neighbours'. But a coarser tile above it knows the land twice as far around, and so on up to the coarsest. So
 * one step to each side is looked at on every storey of that pyramid. What is found for a place on the border of two tiles is the same for both, because the samples are.
 * Runs in the worker that unpacks the map, where hundreds of tiles wait their turn at the start, and in tests.
 */

/** Heights of one tile, (cells + 3)^2 with their border, and where it lies in the quadtree. */
export interface Storey { heights: Float32Array; level: number; i: number; j: number }

/** Directions in which the land is looked at: east first, then turning by 45 degrees towards the south, and so on round. */
export const AROUND = 8;
const WAY_X = [1, 1, 0, -1, -1, -1, 0, 1];
const WAY_Z = [0, 1, 1, 1, 0, -1, -1, -1];
const FAR = WAY_X.map((x, k) => Math.hypot(x, WAY_Z[k]!));
/** Bulges and hollows are measured over so many metres to each side, or over one step of the tile where that is more. */
const BULGE = { from: 2, to: 8, full: 0.55 };

/** Part of a tile's grid: its first row and column, and how many of each. */
export interface Part { row: number; column: number; count: number }

/** For every grid point of a part, row by row. */
export interface Openness {
  /** Share of the sky that is open, 0 to 1. A slope loses nothing by its own tilt. */
  open: Float32Array;
  /** From -1 in a hollow to 1 on a ridge. */
  bulge: Float32Array;
  /** Height of the skyline in each direction as the sine of its angle, 0 where it is lower than the place itself. */
  skyline: Float32Array[];
}

/** Looks around from every grid point of a part of the first storey; the others are the tiles above it, finer ones first. */
export function lookAround(cells: number, storeys: readonly Storey[], part: Part): Openness {
  const own = storeys[0]!;
  const { count } = part;
  const points = count * count;
  const plane = () => new Float32Array(points);
  const out: Openness = { open: plane(), bulge: plane(), skyline: WAY_X.map(plane) };
  const spacing = 2 ** own.level;
  const here = plane();
  let bulges = 0;
  for (const [floor, storey] of storeys.entries()) {
    const up = 2 ** (storey.level - own.level);
    const step = 2 ** storey.level;
    const wide = count + 2 * up;
    const land = landAround(cells, own, storey, part);
    if (floor === 0) for (let r = 0; r < count; r++) here.set(land.subarray((r + 1) * wide + 1, (r + 1) * wide + 1 + count), r * count);
    const measures = (step >= BULGE.from && step <= BULGE.to) || (floor === 0 && spacing > BULGE.to);
    if (measures) bulges++;
    for (let k = 0; k < AROUND; k++) {
      const first = (up + WAY_Z[k]! * up) * wide + up + WAY_X[k]! * up;
      const perMetre = 1 / (FAR[k]! * step);
      lookThere(land, first, wide, here, count, perMetre, out.skyline[k]!);
      if (!measures) continue;
      for (let r = 0, p = 0; r < count; r++) {
        for (let q = first + r * wide, end = p + count; p < end; p++, q++) out.bulge[p]! -= (land[q]! - here[p]!) * perMetre;
      }
    }
  }
  finish(own, cells, part, out, AROUND * Math.max(1, bulges) * BULGE.full, spacing);
  return out;
}

/** Raises the skyline in one direction to that of the land there: `first` is the place that the first point looks at. */
function lookThere(land: Float32Array, first: number, wide: number, here: Float32Array, count: number, perMetre: number, highest: Float32Array): void {
  for (let r = 0, p = 0; r < count; r++) {
    for (let q = first + r * wide, end = p + count; p < end; p++, q++) {
      const rise = (land[q]! - here[p]!) * perMetre;
      if (rise > highest[p]!) highest[p] = rise;
    }
  }
}

/** Room for landAround(), by size: a tile needs megabytes of it, one after the other. */
const rooms = new Map<number, Float32Array>();

/**
 * Heights of a storey at the grid points of the part and of `up` more lines on every side, which is one step of that storey. The sea is level, however deep its floor
 * lies. The answer is good until the next call.
 */
function landAround(cells: number, own: Storey, { heights, level, i, j }: Storey, { row, column, count }: Part): Float32Array {
  const up = 2 ** (level - own.level);
  const wide = count + 2 * up;
  const [cols, colPast] = laid((own.i - i * up) * cells + column - up, wide, up, cells);
  const [rows, rowPast] = laid((own.j - j * up) * cells + row - up, wide, up, cells);
  const out = rooms.get(wide) ?? new Float32Array(wide * wide);
  rooms.set(wide, out);
  let [north, south] = [new Float32Array(wide), new Float32Array(wide)];
  const across = (r: number, into: Float32Array) => {
    const from = (r + 1) * (cells + 3) + 1;
    for (let c = 0; c < wide; c++) {
      const q = from + cols[c]!;
      into[c] = heights[q]! + (heights[q + 1]! - heights[q]!) * colPast[c]!;
    }
  };
  let at = NaN;
  for (let r = 0, o = 0; r < wide; r++) {
    const line = rows[r]!;
    if (line !== at) {
      if (line === at + 1) [north, south] = [south, north];
      else across(line, north);
      across(line + 1, south);
      at = line;
    }
    const past = rowPast[r]!;
    for (let c = 0; c < wide; c++, o++) {
      const h = north[c]! + (south[c]! - north[c]!) * past;
      out[o] = h > 0 ? h : 0;
    }
  }
  return out;
}

/** Turns the sums into shares: what the land hides beyond the tilt of the ground itself counts as lost sky. */
function finish(own: Storey, cells: number, { row, column, count }: Part, { open, bulge, skyline }: Openness, bulges: number, spacing: number): void {
  const h = own.heights;
  const w = cells + 3;
  const points = count * count;
  for (const high of skyline) for (let p = 0; p < points; p++) high[p] = sine(high[p]!);
  open.fill(0);
  for (let k = 0; k < AROUND / 2; k++) {
    // a slope that climbs one way falls the other way
    const [ahead, behind] = [skyline[k]!, skyline[k + AROUND / 2]!];
    const [x, z] = [WAY_X[k]! / (2 * spacing * FAR[k]!), WAY_Z[k]! / (2 * spacing * FAR[k]!)];
    for (let r = 0, p = 0; r < count; r++) {
      for (let c = 0, q = (row + r + 1) * w + column + 1; c < count; c++, p++, q++) {
        const tilt = sine((h[q + 1]! - h[q - 1]!) * x + (h[q + w]! - h[q - w]!) * z);
        const [lostAhead, lostBehind] = [ahead[p]! - (tilt > 0 ? tilt : 0), behind[p]! - (tilt < 0 ? -tilt : 0)];
        open[p]! += (lostAhead > 0 ? lostAhead : 0) + (lostBehind > 0 ? lostBehind : 0);
      }
    }
  }
  for (let p = 0; p < points; p++) {
    open[p] = 1 - open[p]! / AROUND;
    bulge[p] = Math.max(-1, Math.min(1, bulge[p]! / bulges));
  }
}

/** Sine of the angle that climbs so much per metre. */
const sine = (rise: number): number => rise / Math.sqrt(1 + rise * rise);

/** For `count` grid lines from `first` on: the line before on a grid that is `up` times wider, and the share of the way to the next. */
function laid(first: number, count: number, up: number, cells: number): [Int32Array, Float32Array] {
  const line = new Int32Array(count);
  const past = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const at = (first + k) / up;
    line[k] = Math.min(Math.floor(at), cells);
    past[k] = at - line[k]!;
  }
  return [line, past];
}
