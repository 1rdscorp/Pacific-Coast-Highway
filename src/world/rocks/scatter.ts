/**
 * Decides where loose rocks lie, always the same ones for the same square of land: heaps at the foot of cliffs and road cuts, scree on bare slopes, and boulders where the
 * sea has broken the coast. Drawing (Rocks.ts) and physics (RockColliders.ts) both ask here, so that one runs into what one sees.
 *
 * Each square is covered with grids of spots, a wide one for large rocks and a narrow one for small stones. At every spot the ground says how likely a rock is, a throw of the
 * dice decides, and the road has the last word.
 */
import { dice } from '../../core/dice';
import { clamp, lerp, random, smoothstep } from '../../core/math';
import type { MapSection, TileData } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { sampleTile } from '../../map/tileMesh';
import { vergeHeight } from '../../map/vergeShape';
import type { Keepout, RoadSide } from '../plants/Keepout';

/** Edge of one square, metres. */
export const ROCK_SQUARE = 32;
/** The shapes there are: rock-1 to rock-6 in models.json. */
export const SHAPES = 6;

export interface Rock {
  /** Middle of the rock, map coordinates. */
  x: number; y: number; z: number;
  /** Half its width, metres. */
  size: number;
  shape: number;
  /** How it lies: a unit quaternion. */
  turn: [x: number, y: number, z: number, w: number];
  /** Height of the ground at its middle, and how much that rises per metre to the east and to the south. */
  ground: number;
  lean: [x: number, z: number];
  /** Where it has broken off: its colour is taken from the photo there. */
  from: { x: number; z: number };
  /** It lies on a trail, and wheels climb over it, however small it is. */
  climb?: true;
  /** Its own colour, red, green and blue from 0 to 255, whatever the photo shows here. */
  colour?: readonly [red: number, green: number, blue: number];
}

/** Sizes: half the width of the smallest and of the largest rock of a grid, metres; how much commoner small ones are; and the distance between spots. */
export const GRIDS = [
  { gap: 6, size: [0.55, 2.5], steep: 2.4, seed: 11, large: true },
  { gap: 2.6, size: [0.22, 0.6], steep: 2, seed: 12, large: false },
  { gap: 0.9, size: [0.06, 0.24], steep: 1.7, seed: 13, large: false },
] as const;

const LYING = {
  /** A wall stands against the sky at least 20 degrees high, which is this much as the terrain tiles note it: the sine, with 255 for straight up. */
  wall: 87,
  /** Steps towards it at which bare rock is looked for that a stone may have come from, metres. */
  steps: [2, 4, 7, 11, 16],
  /** Ground steeper than the second number (rise per metre) holds no loose rock, below the first one it all stays. */
  holds: [0.6, 0.95],
  /** Chance at the foot of a high wall, for each grid. */
  chance: [0.6, 0.65, 0.85],
  /** The same for bare slopes without a wall above, and for the edge of the sea. */
  scree: [0.004, 0.05, 0.16],
  shore: [0.55, 0.5, 0.16],
  /** Heights above the sea between which the waves have their boulders, metres. */
  surf: [-1.9, -0.2, 3.4, 6],
  /** Share of its height that lies in the ground. */
  buried: [0.28, 0.5],
  /** A rock a metre or more to each side is tipped over this much less than a stone: it has found its place. */
  settled: 0.55,
} as const;

const ROADSIDE = {
  /** Clear ground between the gravel beside the road and a rock, metres, and for each metre of its size. Stones up to `small` may lie right beside the gravel. */
  gap: 0.45, perSize: 1.5, small: 0.13,
  /** Closer to the gravel than this a rock rises no higher above the road than `top`, or it would hide the bend. Metres. */
  near: 9, top: 0.55,
};

/** What the ground says about one spot. */
interface Spot { height: number; lean: Rock['lean']; slope: number; wall: number; bare: number; from: { x: number; z: number } }

export class Scatter {
  private readonly side: RoadSide = { across: 0, gap: 0, past: 0, inner: 0, outer: 0, reach: 0, rough: 0 };
  private tile!: TileData;

  /** `share` is the part of all rocks that is wanted, 0 to 1: the largest ones stay. */
  constructor(private readonly section: MapSection, private readonly keepout: Keepout, private readonly share = 1) {}

  /** The rocks of the square with its north-west corner at (x0, z0), which lies inside `tile`, the finest land there. Large ones first. */
  square(x0: number, z0: number, tile: TileData): Rock[] {
    const out: Rock[] = [];
    for (const g of GRIDS.keys()) for (const step of this.lay(g, x0, z0, tile, out)) void step;
    return out;
  }

  /** The rocks of one grid in small steps, for whoever has little time per frame. They are added to `out`. One call has to be finished before the next is begun. */
  *lay(g: number, x0: number, z0: number, tile: TileData, out: Rock[]): Generator<void> {
    const { gap, size: [least, most], steep, seed, large } = GRIDS[g]!;
    this.tile = tile;
    if (tile.max < LYING.surf[0] || (!large && tile.level > 1)) return;
    this.keepout.enter(x0, z0, ROCK_SQUARE);
    const rnd = random(dice(x0 / ROCK_SQUARE, z0 / ROCK_SQUARE, seed) * 4294967296);
    const share = large ? Math.sqrt(this.share) : this.share;
    const n = Math.round(ROCK_SQUARE / gap);
    const wide = ROCK_SQUARE / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        // all the dice are thrown before looking at the ground, so that one rock more or less does not change the others
        const [x, z, chance, size, shape] = [x0 + (i + rnd()) * wide, z0 + (j + rnd()) * wide, rnd(), rnd(), rnd()];
        const lies = [rnd(), rnd(), rnd(), rnd()] as const;
        if (chance > 0.85 * share) continue; // nowhere are rocks more likely
        const spot = this.look(x, z);
        if (!spot || chance > this.odds(spot, g) * share) continue;
        const half = least + (most - least) * size ** steep;
        const rock = this.put(x, z, half, Math.min(SHAPES - 1, Math.floor(shape * SHAPES)), lies, spot);
        if (rock) out.push(rock);
      }
      if (j % 2) yield;
    }
  }

  /** How likely a rock of grid `g` is at a spot. */
  private odds({ height, slope, wall, bare }: Spot, g: number): number {
    const holds = smoothstep(LYING.holds[1], LYING.holds[0], slope);
    if (!holds) return 0;
    const [deep, low, high, dry] = LYING.surf;
    const surf = smoothstep(deep, low, height) * smoothstep(dry, high, height);
    const heap = wall * LYING.chance[g]!;
    const scree = bare * smoothstep(0.25, 0.55, slope) * LYING.scree[g]!;
    // beaches of sand stay clean, but for what lies under the cliff
    const shore = surf * (0.25 * wall + 0.75 * this.rocky(slope)) * LYING.shore[g]!;
    return holds * Math.max(heap, scree, shore);
  }

  /** Share of rock on the ground of the current spot, by the map. */
  private rock = 0;
  private rocky(slope: number): number {
    return this.rock * smoothstep(0.02, 0.12, slope);
  }

  private look(x: number, z: number): Spot | null {
    const here = this.land(x, z);
    if (!here || here.height < LYING.surf[0]) return null;
    const slope = Math.hypot(here.gx, here.gz);
    const ground = this.materials(x, z);
    this.rock = ground.rock;
    // walk to where the land stands highest against the sky, and see how much bare steep rock is there
    let wall = 0;
    const from = { x, z };
    const { skyline } = this.within(x, z)!.attributes;
    let way = 0;
    for (let k = 1; k < AROUND; k++) if (skyline[ground.at * AROUND + k]! > skyline[ground.at * AROUND + way]!) way = k;
    const [ex, ez] = [Math.cos((way * 2 * Math.PI) / AROUND), Math.sin((way * 2 * Math.PI) / AROUND)];
    const steps = skyline[ground.at * AROUND + way]! > LYING.wall ? LYING.steps : [];
    for (const far of steps) {
      const [ux, uz] = [x + ex * far, z + ez * far];
      const up = this.land(ux, uz);
      if (!up) break;
      const steep = smoothstep(0.75, 1.3, Math.hypot(up.gx, up.gz)) * smoothstep(0.35, 0.75, this.materials(ux, uz).rock);
      const above = smoothstep(0.8, 3.5, up.height - here.height);
      const w = steep * above * (1 - far / 30);
      if (w > wall) {
        wall = w;
        [from.x, from.z] = [ux, uz];
      }
    }
    return { height: here.height, lean: [here.gx, here.gz], slope, wall, bare: Math.max(ground.earth, ground.rock), from };
  }

  private put(x: number, z: number, size: number, shape: number, [tilt, turn, roll, deep]: readonly [number, number, number, number], spot: Spot): Rock | null {
    const side = this.keepout.roadside(x, z, size, this.side);
    if (!side) return null;
    let { height, lean } = spot;
    if (side.past < Infinity) {
      // the strip that joins the gravel or a trail to the land may lie well above it
      const strip = vergeHeight(side.inner, side.outer, side.past, side.reach, height) + side.rough;
      if (strip > height + 0.1) lean = [0, 0];
      height = Math.max(height, strip);
    }
    if (side.gap < 30) {
      if (side.gap < (size < ROADSIDE.small ? 0 : ROADSIDE.gap) + ROADSIDE.perSize * size) return null;
      // keep the bend in view: near the road rocks are low
      const road = this.section.road.nearest(x, z);
      const above = this.section.road.height(road.s, road.d) + ROADSIDE.top - height;
      if (side.gap < ROADSIDE.near && size * 0.8 > Math.max(above, 0.2)) return null;
    }
    const buried = lerp(LYING.buried[0], LYING.buried[1], deep) + 0.12 * clamp(spot.slope, 0, 1);
    const y = height + size * 0.66 * (1 - 2 * buried) * Math.hypot(1, ...lean); // rocks are about two thirds as high as wide
    if (this.keepout.blocks(x, y, z, size, size)) return null;
    return { x, y, z, size, shape, turn: lying(tilt * (1 - LYING.settled * Math.min(1, size)), turn, roll, lean), ground: height, lean, from: spot.from };
  }

  private land(x: number, z: number): { height: number; gx: number; gz: number } | null {
    const t = this.within(x, z);
    return t && sampleTile(this.section.manifest.terrain.cells, t.spacing, t.heights, (x - t.x0) / t.spacing, (z - t.z0) / t.spacing);
  }

  private within(x: number, z: number): TileData | null {
    const { tile: t } = this;
    if (x >= t.x0 && z >= t.z0 && x < t.x0 + t.size && z < t.z0 + t.size) return t;
    return this.section.finestTile(x, z) ?? null;
  }

  /** What the map says about the ground, and the number of the corner of the tile next to it. */
  private materials(x: number, z: number): { rock: number; earth: number; at: number } {
    const t = this.within(x, z)!;
    const { cells } = this.section.manifest.terrain;
    const at = (v: number, v0: number) => clamp(Math.round((v - v0) / t.spacing), 0, cells);
    const k = at(z, t.z0) * (cells + 1) + at(x, t.x0);
    const { ground } = t.attributes;
    return { rock: ground[k * 4]! / 255, earth: ground[k * 4 + 2]! / 255, at: k };
  }
}

/** Any turn on ground that leans, tipped over by up to 40 degrees to any side; the first three numbers run from 0 to 1. */
export function lying(tilt: number, turn: number, way: number, [gx, gz]: Rock['lean']): Rock['turn'] {
  const half = (tilt * 40 * Math.PI) / 360;
  const [cy, sy] = [Math.cos(turn * Math.PI), Math.sin(turn * Math.PI)];
  const [ct, st] = [Math.cos(half), Math.sin(half)];
  const [ax, az] = [Math.cos(way * 6.2832) * st, Math.sin(way * 6.2832) * st];
  // first the turn, then the tilt
  const [x, y, z, w] = [ax * cy - az * sy, ct * sy, az * cy + ax * sy, ct * cy];
  // and then all of that as the ground leans, whose upright is (-gx, 1, -gz)
  const upright = 1 / Math.hypot(gx, 1, gz);
  const long = Math.sqrt(2 * (1 + upright));
  const [lx, lz, lw] = [(-gz * upright) / long, (gx * upright) / long, (1 + upright) / long];
  return [lw * x + lx * w - lz * y, lw * y + lz * x - lx * z, lw * z + lz * w + lx * y, lw * w - lx * x - lz * z];
}
