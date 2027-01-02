/**
 * The bed of a rill on the land. On the photo one cannot tell it from the earth around it, so it is marked here: wet stones where it runs level, wet rock where it falls, and bare earth along both of its
 * banks. A river is wide enough to have its own bed on the photo.
 */
import { smoothstep } from '../../core/math';
import type { Creek } from '../../map/trail/Creeks';
import { gridLayout, type TileAttributes } from '../../map/tileMesh';
import type { TileShape } from './tileShape';

/** Creeks that are nowhere narrower than this are rivers, metres. */
const RILL = 4;
/** Up to the first number beyond the water of a rill, metres, the land is wet, and none of it from the second on. The same for bare ground. */
const WET = [0, 0.9] as const, BARE = [0.5, 1.7] as const;
/** From bed to bed its edge wanders by up to so many metres. */
const WANDERS = 0.5;
/**
 * A bed that falls by so much per metre is stones, and one that falls by the second number is rock. Where it is a cliff, from the first number on, so are its banks, for so many metres beyond the bare
 * ground, and round the pools at its head and at its foot up to so many points of the creek away.
 */
const FALLS = [0.1, 0.35] as const, CLIFF = { from: [0.45, 0.9], banks: 3.5, pools: 4 } as const;
/** Those banks are rock only where the land is steep: from none to all of it, as the sine of its slope. */
const STEEP = [0.45, 0.7] as const;
/** How stony a bed is that is not rock, and how much of its rock shows. */
const STONY = 0.82, ROCKY = 0.9;

/** A point of a creek: the height of its water, half its width, how steep it is, as a share of rock, and how much of a cliff it comes down. */
export interface BedPoint { x: number; z: number; level: number; half: number; rock: number; cliff: number; rill: boolean }
/** All from 0 to 1. `cliff` is how much rock there is at least on the land itself. */
export interface Bed { bare: number; wet: number; rock: number; stony: number; cliff: number }

const known = new WeakMap<Creek, BedPoint[]>();

function pointsOf(creek: Creek): BedPoint[] {
  let all = known.get(creek);
  if (!all) {
    const { points } = creek;
    const rill = Math.min(...points.map((p) => p[3])) < RILL;
    const falls = points.map((_, k) => {
      const [a, b] = [points[Math.max(0, k - 1)]!, points[Math.min(points.length - 1, k + 1)]!];
      return (a[2] - b[2]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1);
    });
    all = points.map(([x, z, level, width], k) => {
      const around = Math.max(...falls.slice(Math.max(0, k - CLIFF.pools), k + CLIFF.pools + 1));
      return { x, z, level, half: width / 2, rock: smoothstep(...FALLS, falls[k]!), cliff: smoothstep(...CLIFF.from, around), rill };
    });
    known.set(creek, all);
  }
  return all;
}

/** All points of creeks whose water is up to `reach` metres away from a place. */
export const creekNear = (creeks: readonly Creek[], x: number, z: number, reach: number): BedPoint[] =>
  creeks.flatMap((creek) => (creek.near(x, z, reach) ? pointsOf(creek).filter((p) => Math.hypot(p.x - x, p.z - z) < reach + p.half) : []));

/** The point whose water is the nearest to a place. */
export function nearestOf(points: readonly BedPoint[], x: number, z: number): BedPoint | null {
  let least = Infinity, best: BedPoint | null = null;
  for (const p of points) {
    const beyond = Math.hypot(p.x - x, p.z - z) - p.half;
    if (beyond >= least) continue;
    least = beyond;
    best = p;
  }
  return best;
}

/** How steep the land is at a corner of a tile, from 0 to 1 where it can be a cliff. */
export const steepAt = ({ normal }: Pick<TileAttributes, 'normal'>, v: number): number => smoothstep(...STEEP, Math.hypot(normal[v * 4]!, normal[v * 4 + 1]!) / 127);

/** What the land is like at a place so many metres beyond the water of a rill, or null where that does not change it. `steep` is what steepAt() says of it. */
export function bedAt(beyond: number, at: Pick<BedPoint, 'rock' | 'cliff'>, steep: number, x: number, z: number, out: Bed): Bed | null {
  const cliff = at.cliff * steep;
  const over = beyond + WANDERS * 0.5 * (Math.sin(1.7 * x + 0.9 * z) + Math.sin(2.9 * z - 2.3 * x));
  out.bare = 1 - smoothstep(...BARE, over);
  out.cliff = cliff * (1 - smoothstep(BARE[1], BARE[1] + CLIFF.banks, over));
  if (out.bare <= 0 && out.cliff <= 0) return null;
  out.wet = 1 - smoothstep(...WET, over);
  out.bare *= 1 - cliff * (1 - out.wet); // dry rock beside falls is the rock of the land
  out.rock = ROCKY * at.rock * Math.min(1, 2.5 * out.bare);
  out.stony = STONY * (1 - at.rock) * out.wet;
  return out;
}

const here = {} as Bed;

/**
 * Draws them into the numbers of a tile, which stay as they are: this returns others, or null where there is no rill. `roadside` is what roadside.ts has found there. On trodden ground the numbers have other
 * meanings (groundRules.ts).
 */
export function layBeds({ attributes, grid: { cells } }: Pick<TileShape, 'attributes' | 'grid'>, tile: { x0: number; z0: number; size: number }, creeks: readonly Creek[], roadside: Uint8Array | null):
{ ground: Uint8Array; roadside: Float32Array } | null {
  const { x0, z0, size } = tile;
  const step = size / cells, n = cells + 1;
  const beds = creekNear(creeks, x0 + size / 2, z0 + size / 2, size * Math.SQRT1_2 + BARE[1] + CLIFF.banks + WANDERS).filter((p) => p.rill);
  if (!beds.length) return null;
  const { row, col, vertexCount } = gridLayout(cells);
  const beyond = new Float32Array(n * n).fill(Infinity), nearest: BedPoint[] = [];
  for (const p of beds) {
    const r = p.half + BARE[1] + (p.cliff && CLIFF.banks) + WANDERS;
    for (let j = Math.max(0, Math.ceil((p.z - r - z0) / step)); j <= Math.min(cells, Math.floor((p.z + r - z0) / step)); j++) {
      for (let i = Math.max(0, Math.ceil((p.x - r - x0) / step)); i <= Math.min(cells, Math.floor((p.x + r - x0) / step)); i++) {
        const over = Math.hypot(x0 + i * step - p.x, z0 + j * step - p.z) - p.half;
        if (over >= beyond[j * n + i]!) continue;
        beyond[j * n + i] = over;
        nearest[j * n + i] = p;
      }
    }
  }
  const ground = attributes.ground.slice();
  const marks = new Float32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    const k = row[v]! * n + col[v]!;
    const gravel = (roadside?.[v] ?? 0) / 255;
    marks[v] = gravel;
    const bed = gravel || beyond[k] === Infinity ? null : bedAt(beyond[k]!, nearest[k]!, steepAt(attributes, v), x0 + col[v]! * step, z0 + row[v]! * step, here);
    if (!bed) continue;
    marks[v] = -bed.bare - bed.wet;
    putBed(ground, v, bed);
  }
  return { ground, roadside: marks };
}

/** Writes this share of a bed over the four numbers of a corner: rock, loose stones, earth, and what wheels have polished, which is nothing. */
export function putBed(ground: Uint8Array, v: number, { bare, rock, stony, cliff }: Bed, share = 1): void {
  const o = v * 4;
  ground[o] = Math.max(ground[o]!, 255 * cliff * share);
  for (const k of [2, 3]) ground[o + k] = ground[o + k]! * (1 - cliff * share);
  const left = 1 - bare * share;
  ground[o] = Math.min(255, ground[o]! * left + 255 * rock * share);
  ground[o + 1] = Math.min(255, ground[o + 1]! * left + 255 * stony * share);
  ground[o + 2] = ground[o + 2]! * left + 255 * bare * share;
  ground[o + 3] = ground[o + 3]! * left;
}
