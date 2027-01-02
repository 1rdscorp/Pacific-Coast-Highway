/** A trail from afar: its smooth path alone, without relief, in long pieces of few triangles. The near pieces have turned into exactly this where they end. */
import { clamp, smoothstep } from '../../core/math';
import type { MapSection } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import type { RoadPoint } from '../../map/RoadPath';
import type { Relief } from '../../map/trail/obstacles';
import { PIECE, snap, type TrailGrid } from '../../map/trail/TrailGrid';
import { besideRoad } from '../../map/vergeShape';
import { creekNear, type BedPoint } from '../terrain/creekBeds';
import { wetBeside } from './besideCreek';
import { blankPatch, type Patch } from './patch';

/** Near pieces that one strip is as long as. */
export const PARTS = 4;
export const STRIP = PARTS * PIECE;
/** Rows for the length of a near piece: 1.6 m apart, even where the path dives into a ford it bends by no more than two or three centimetres between two of them. */
export const STRIP_ROWS = 10;
/** Across: shares of the way to the edge, and metres beyond it. The last one dives under the land. */
const ACROSS = [0, 0.55, 1] as const, BEYOND = [0.9, 2.6] as const;
const DIVE = 0.3;
/** How bare it is there. Beyond the edge it has the colour of the land. */
const BARE = [0.85, 0.85, 0.6, 0, 0] as const;
/** And so many metres beyond the end of the path. */
const GONE = 1;
const SIDE = ACROSS.length + BEYOND.length - 1;
const COLUMNS = 2 * SIDE + 1;
/** Its tiles have the same photo as the finest ones, which have none of their own. */
const LEVEL = 1;

const here = {} as Relief;
const p = {} as RoadPoint;

/** The strip on one tile of land: `parts` are the triangles along each near piece, so that it can leave out those that are drawn finely. */
export interface FarPatch extends Patch { parts: Uint16Array[] }

/** One patch for every tile on which the strip from `s0` on lies, all of which must have arrived. `land` is the height of the bare ground. */
export function farStrip(section: Pick<MapSection, 'tile' | 'manifest' | 'creeks'>, { path, relief }: TrailGrid, s0: number, land: (x: number, z: number) => number | null): FarPatch[] {
  const { cells } = section.manifest.terrain;
  const size = cells << LEVEL;
  const s1 = Math.min(s0 + STRIP, path.net!.length);
  const rows = Math.max(1, Math.ceil(((s1 - s0) / PIECE) * STRIP_ROWS - 1e-6));
  const mid = path.at((s0 + s1) / 2);
  const creek = creekNear(section.creeks, mid.x, mid.z, STRIP);
  const corners = Array.from({ length: (rows + 1) * COLUMNS }, (_, v) => corner(path, relief, creek, Math.min(s0 + (Math.floor(v / COLUMNS) * PIECE) / STRIP_ROWS, s1), v % COLUMNS, land));
  const found = new Map<string, number[][]>();
  if (s1 > path.length) corners.forEach((at, v) => runOn(path.net!, at, Math.min(s0 + (Math.floor(v / COLUMNS) * PIECE) / STRIP_ROWS, s1) - path.length, v % COLUMNS, land));
  for (let r = 0; r < rows; r++) for (let c = 0; c + 1 < COLUMNS; c++) {
    const a = r * COLUMNS + c, b = a + 1, e = a + COLUMNS, f = e + 1;
    for (const triangle of [[a, b, e], [b, f, e]]) {
      const middle = (of: 'x' | 'z') => triangle.reduce((sum, v) => sum + corners[v]![of], 0) / 3;
      const key = `${Math.floor(middle('x') / size)}/${Math.floor(middle('z') / size)}`;
      let parts = found.get(key);
      if (!parts) found.set(key, (parts = Array.from({ length: PARTS }, () => [])));
      parts[Math.floor(r / STRIP_ROWS)]!.push(...triangle);
    }
  }
  return [...found].map(([key, parts]) => {
    const [i, j] = key.split('/').map(Number) as [number, number];
    const patch = blankPatch(section.tile(LEVEL, i, j)!, corners.length, Uint16Array.from(parts.flat()));
    corners.forEach((at, v) => put(patch, v, at, cells));
    return { ...patch, parts: parts.map((list) => Uint16Array.from(list)) };
  });
}

/** So far apart the places are that tilesUnder() looks at, metres, and so far around each of them. */
const LOOKS = { apart: 4, around: 3 };

/** Tiles of one level that the trail lies on from `s0` to `s1`, with the strip beside it. One that it only comes close to may be among them, but none is missing. */
export function tilesUnder(net: TrailGrid, s0: number, s1: number, size: number, level: number): [level: number, i: number, j: number][] {
  const { path } = net;
  const found = new Map<string, [number, number, number]>();
  const wide = size << level;
  const { apart, around } = LOOKS;
  for (let s = s0; s < s1 + apart; s += apart) {
    const at = Math.min(s, path.length), further = Math.min(s, net.length) - at;
    const { tx, tz } = path.at(at, p);
    for (const side of [-1, 1]) {
      const reach = path.edge(at, side) + BEYOND[1];
      for (let d = 0; d < reach + apart; d += apart) {
        const { x, z } = path.offset(at, side * Math.min(d, reach));
        for (const [u, v] of [[-around, -around], [around, -around], [-around, around], [around, around]] as const) {
          const [i, j] = [Math.floor((x + tx * further + u) / wide), Math.floor((z + tz * further + v) / wide)];
          found.set(`${i}/${j}`, [level, i, j]);
        }
      }
    }
  }
  return [...found.values()];
}

interface Corner { x: number; y: number; z: number; nx: number; nz: number; rock: number; loose: number; bare: number; wet: number }

function corner(path: TrailGrid['path'], relief: TrailGrid['relief'], creek: readonly BedPoint[], s: number, c: number, land: (x: number, z: number) => number | null): Corner {
  path.at(s, p);
  const { tx, tz, grade } = p;
  const k = Math.abs(c - SIDE), side = c < SIDE ? -1 : 1;
  const edge = path.edge(s, side);
  const beyond = k < ACROSS.length ? 0 : BEYOND[k - ACROSS.length]!;
  const d = side * (beyond ? edge + beyond : edge * ACROSS[k]!);
  const x = snap(p.x - tz * d), z = snap(p.z + tx * d);
  const ground = beyond ? land(x, z) : null;
  const y = !beyond ? path.height(s, d) : k === SIDE ? Math.min(ground ?? Infinity, besideRoad(path, s, side, path.verge)) - DIVE : besideRoad(path, s, side, beyond, ground ?? undefined);
  const lean = path.value(side < 0 ? 'gslope_l' : 'gslope_r', s) * side;
  const gx = grade * tx - lean * tz, gz = grade * tz + lean * tx;
  const len = Math.hypot(gx, 1, gz);
  const { rock, loose, worn, damp } = relief.at(s, d, edge, Math.min(edge, path.edge(s, -side)), here);
  return { x, y, z, nx: -gx / len, nz: -gz / len, rock, loose, bare: BARE[k]!, wet: Math.max(damp, wetBeside(creek, x, z, y, worn)) };
}

function put(out: Patch, v: number, { x, y, z, nx, nz, rock, loose, bare, wet }: Corner, cells: number): void {
  const { attributes: a, x0, z0, size, spacing } = out.tile;
  out.position[v * 3] = (x - x0) / size;
  out.position[v * 3 + 2] = (z - z0) / size;
  out.height[v * 2] = out.height[v * 2 + 1] = y;
  out.low = Math.min(out.low, y);
  out.high = Math.max(out.high, y);
  for (const o of [0, 2]) { out.normal[v * 4 + o] = nx * 32767; out.normal[v * 4 + o + 1] = nz * 32767; }
  const k = clamp(Math.round((z - z0) / spacing), 0, cells) * (cells + 1) + clamp(Math.round((x - x0) / spacing), 0, cells);
  const own = [255 * rock, 255 * loose, 255, 0];
  for (let m = 0; m < 4; m++) out.ground[v * 4 + m] = a.ground[k * 4 + m]! * (1 - bare) + own[m]! * bare;
  out.trodden[v] = -bare - (bare && wet);
  out.sky[v * 4] = out.sky[v * 4 + 1] = a.sky[k * 4]!;
  out.sky[v * 4 + 2] = out.sky[v * 4 + 3] = 128;
  for (let q = 0; q < AROUND; q++) out.skyline[v * AROUND + q] = a.skyline[k * AROUND + q]!;
}

/** Beyond the end of the path the strip runs on like the net of the trail, and its earth ends there. */
function runOn(net: TrailGrid, at: Corner, metres: number, c: number, land: (x: number, z: number) => number | null): void {
  if (metres <= 0) return;
  net.runOn(at, metres, land);
  if (c === 0 || c === COLUMNS - 1) at.y -= DIVE;
  at.bare *= 1 - smoothstep(0, GONE, metres);
}
