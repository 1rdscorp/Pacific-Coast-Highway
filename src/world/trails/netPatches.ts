/** Makes what is drawn of a piece of the net of a trail: its corners with all that the shader of the ground wants to know. */
import { clamp, smoothstep } from '../../core/math';
import type { MapSection } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { noise } from '../../map/trail/obstacles';
import { COLUMNS, netIndices, ROW, type TrailPiece } from '../../map/trail/TrailGrid';
import { bedAt, creekNear, nearestOf, putBed, steepAt, type Bed, type BedPoint } from '../terrain/creekBeds';
import { CREEK_REACH, raggedness, wetBeside } from './besideCreek';
import { blankPatch, type Patch } from './patch';

/** Rows and columns that are looked at to either side to find out whether a corner lies in a hollow. */
const AROUND_ROWS = 3, AROUND_COLUMNS = 2;
/** A hollow so many metres deep loses so much of the light of the sky. Ground that lies below the smooth path loses up to `most` of it, from the first depth to the second. */
const SHADY = { deep: 0.22, loses: 0.5, sunk: [0.05, 0.3], most: 0.65 } as const;
/** Creeks matter to a piece up to so many metres from its middle. */
const CREEK = 14;
/**
 * Rock on a trail is worn by wheels and lies under the earth of its banks: its border runs so many metres inside or outside the edge, to and fro, and earth has gathered in places on it. From the first number
 * of that noise on there is some, and from the second on no rock can be seen.
 */
const ROCK = { inside: 0.15, wanders: 1.3, earth: [0.6, 0.72] } as const;
/** What is done at a time has so many rows. */
const STEP = 10;

const here = {} as Bed;

/** Where the net of a piece lies, by tile of the finest land: its triangles on each, which is one nearly always. */
function byTile({ rows, origin, x, z }: TrailPiece, cells: number): Map<string, number[]> {
  const index = netIndices(0, rows);
  const found = new Map<string, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!, b = index[t + 1]!, c = index[t + 2]!;
    const key = `${Math.floor((origin.x + (x[a]! + x[b]! + x[c]!) / 3) / cells)}/${Math.floor((origin.z + (z[a]! + z[b]! + z[c]!) / 3) / cells)}`;
    const list = found.get(key);
    if (list) list.push(a, b, c);
    else found.set(key, [a, b, c]);
  }
  return found;
}

/**
 * The way the net faces at every corner of a row, by its own heights or by those of the smooth path. At the ends of the piece the next row lies on its neighbour, and counts all the same, or a line would show
 * there.
 */
function facing(p: TrailPiece, r: number, by: 'y' | 'plain', before: TrailPiece | null, after: TrailPiece | null, out: Int16Array, o: number): void {
  const { rows } = p;
  const [back, b0] = r ? [p, r - 1] : before ? [before, before.rows - 1] : [p, r];
  const [ahead, f0] = r < rows ? [p, r + 1] : after ? [after, 1] : [p, r];
  const shiftX = ahead.origin.x - back.origin.x, shiftZ = ahead.origin.z - back.origin.z;
  const y = p[by];
  for (let c = 0; c < COLUMNS; c++) {
    const v = r * COLUMNS + c;
    const l = c ? v - 1 : v, q = c < COLUMNS - 1 ? v + 1 : v;
    const b = b0 * COLUMNS + c, f = f0 * COLUMNS + c;
    const ux = p.x[q]! - p.x[l]!, uz = p.z[q]! - p.z[l]!, uy = y[q]! - y[l]!;
    const wx = ahead.x[f]! - back.x[b]! + shiftX, wz = ahead.z[f]! - back.z[b]! + shiftZ, wy = ahead[by][f]! - back[by][b]!;
    const nx = uz * wy - uy * wz, ny = ux * wz - uz * wx, nz = uy * wx - ux * wy;
    const k = (ny < 0 ? -32767 : 32767) / (Math.hypot(nx, ny, nz) || 1);
    out[v * 4 + o] = nx * k;
    out[v * 4 + o + 1] = nz * k;
  }
}

/** One patch for every tile of land that the piece lies on, added to `out` in small steps. `before` and `after` are its neighbours, if there are any. All tiles must have arrived. */
export function* netPatches(
  section: Pick<MapSection, 'tile' | 'manifest' | 'creeks'>, p: TrailPiece, before: TrailPiece | null, after: TrailPiece | null, out: Patch[],
): Generator<void> {
  const { cells } = section.manifest.terrain;
  const { rows, origin } = p;
  const n = (rows + 1) * COLUMNS;
  const normal = new Int16Array(n * 4);
  for (let r = 0; r <= rows; r++) {
    facing(p, r, 'y', before, after, normal, 0);
    facing(p, r, 'plain', before, after, normal, 2);
  }
  yield;
  const creek = creekNear(section.creeks, origin.x, origin.z, CREEK + CREEK_REACH);
  for (const [key, triangles] of byTile(p, cells)) {
    const [i, j] = key.split('/').map(Number) as [number, number];
    const patch = blankPatch(section.tile(0, i, j)!, n, Uint16Array.from(triangles));
    patch.normal = normal;
    for (let r = 0; r <= rows; r++) {
      dress(p, r, patch, cells, creek);
      if (r % STEP === STEP - 1) yield;
    }
    out.push(patch);
  }
}

/** How much of the rock at a place of the trail looks out of the earth, `past` metres beyond its edge. */
function bared(s: number, d: number, past: number): number {
  const border = ROCK.wanders * (noise(1, s, d < 0 ? 5 : 11, 13) - 0.5) - ROCK.inside;
  return (1 - smoothstep(-0.3, 0.3, past - border)) * (1 - smoothstep(...ROCK.earth, 0.65 * noise(1, s, 1.2 * d, 13) + 0.35 * noise(2, s, d, 14)));
}

function dress(p: TrailPiece, r: number, patch: Patch, cells: number, creek: readonly BedPoint[]): void {
  const { rows, origin, y, plain, past, rock, loose, worn, leaves, grown, damp } = p;
  const { tile, position, height, ground, trodden, sky, skyline } = patch;
  const { attributes: land, x0, z0, size, spacing } = tile;
  const up = Math.max(0, r - AROUND_ROWS) * COLUMNS, down = Math.min(rows, r + AROUND_ROWS) * COLUMNS;
  for (let c = 0; c < COLUMNS; c++) {
    const v = r * COLUMNS + c;
    const mapX = origin.x + p.x[v]!, mapZ = origin.z + p.z[v]!;
    const x = mapX - x0, z = mapZ - z0;
    position[v * 3] = x / size;
    position[v * 3 + 2] = z / size;
    const high = (height[v * 2] = y[v]!);
    height[v * 2 + 1] = plain[v]!;
    patch.low = Math.min(patch.low, high, plain[v]!);
    patch.high = Math.max(patch.high, high, plain[v]!);
    const k = clamp(Math.round(z / spacing), 0, cells) * (cells + 1) + clamp(Math.round(x / spacing), 0, cells);
    // the trail goes over into the land beside it, nowhere along a line
    const trail = 1 - smoothstep(-0.15, 0.75, past[v]! + 0.9 * (raggedness(mapX, mapZ) - 0.45));
    const bare = trail * (1 - 0.85 * grown[v]!);
    const bareRock = rock[v]! && rock[v]! * bared(p.s0 + r * ROW, p.d[v]!, past[v]!);
    ground[v * 4] = Math.max(255 * bareRock, land.ground[k * 4]! * (1 - trail));
    ground[v * 4 + 1] = Math.max(255 * loose[v]! * trail, land.ground[k * 4 + 1]! * (1 - trail));
    // That nothing grows here is known already (`trodden`). So bare ground that is no earth is covered with leaves, and green tells there how much wheels have polished it
    ground[v * 4 + 2] = 255 * bare * (1 - leaves[v]!) + land.ground[k * 4 + 2]! * (1 - trail);
    // what grows between the tracks is dry
    ground[v * 4 + 3] = 255 * worn[v]! * bare + land.ground[k * 4 + 3]! * (1 - bare) * (1 - 0.6 * trail);
    let wet = Math.max(damp[v]!, wetBeside(creek, mapX, mapZ, high, worn[v]!)), open = bare;
    const q = trail < 1 && creek.length ? nearestOf(creek, mapX, mapZ) : null;
    const bed = q?.rill ? bedAt(Math.hypot(q.x - mapX, q.z - mapZ) - q.half, q, steepAt(land, k), mapX, mapZ, here) : null;
    if (bed) { // as on the land beside it
      putBed(ground, v, bed, 1 - trail);
      wet = Math.max(wet, bed.wet);
      open = Math.max(open, bed.bare);
    }
    trodden[v] = -open - wet * smoothstep(0.3, 0.6, open);
    // light and shade of the relief itself, on top of that of the land
    const lies = (y[up + c]! + y[down + c]! + y[v - c + Math.max(0, c - AROUND_COLUMNS)]! + y[v - c + Math.min(COLUMNS - 1, c + AROUND_COLUMNS)]!) / 4 - high; // above 0 in a hollow
    const light = land.sky[k * 4]!;
    sky[v * 4] = light * (1 - Math.max(SHADY.loses * clamp(lies / SHADY.deep, 0, 1), SHADY.most * trail * smoothstep(...SHADY.sunk, plain[v]! - high)));
    sky[v * 4 + 1] = light;
    const bulge = clamp(128 - (lies / SHADY.deep) * 110 * trail + (1 - trail) * (land.sky[k * 4 + 2]! - 128), 0, 255);
    sky[v * 4 + 2] = sky[v * 4 + 3] = bulge;
    for (let q = 0; q < AROUND; q++) skyline[v * AROUND + q] = land.skyline[k * AROUND + q]!;
  }
}
