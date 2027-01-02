/**
 * Decides which plants stand in a square of land, always the same ones for the same square.
 *
 * Each square is covered with a jittered grid of spots. At every spot the ground cover sets the odds,
 * a dice throw decides, and the keep-out rules have the last word.
 */
import { dice } from '../../core/dice';
import { clamp, lerp, random, smoothstep } from '../../core/math';
import type { MapSection, TileData } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { sampleTile } from '../../map/tileMesh';
import type { BuildingInfo } from '../../map/types';
import { vergeHeight } from '../../map/vergeShape';
import type { GroundCover, Spot } from './GroundCover';
import { bluff, bushAt, flowersAt, grassAt, iceMat, lushness, mustardAt, patches, shelteredHomes, windbreak, type Home, type Site } from './habitats';
import type { Keepout, RoadSide } from './Keepout';
import { GROWING, LAYERS, NAMES, SPECIES, type LayerName, type SpeciesName } from './species';

/** All plants of one species in one square, best first: those at the end disappear first with distance. */
export interface PlantGroup {
  count: number;
  /** x and z from the square's corner, y above the sea, and size (1 = as modelled). */
  place: Float32Array;
  /** Packed bytes: slope x, slope z, turn, girth. See PlantMaterial.ts. */
  look: Uint32Array;
  /** Packed bytes: red, green, blue of the ground, and how early this plant disappears. */
  tint: Uint32Array;
  /** Packed bytes: how dry it is, how much of it is in flower, which row of its picture it wears or whether its flowers have the other colour, and a random number. */
  own: Uint32Array;
  /** Packed bytes: how high the land stands against the sky where it grows, in four directions from the east by way of the south, and in the four others. See map/openness.ts. */
  skylineA: Uint32Array;
  skylineB: Uint32Array;
}

export interface PlantSquare {
  x0: number; z0: number; size: number;
  low: number; high: number;
  groups: Partial<Record<SpeciesName, PlantGroup>>;
}

/** The ground at one spot: height, rise per metre towards +x and +z, steepness, and how far it bulges up. */
interface Land { y: number; gx: number; gz: number; steep: number; bulge: number }
/** Those with a low `order` are left for longer when plants thin out with distance, and with a `late` below 1 longer still. */
interface Plant {
  x: number; y: number; z: number; size: number; slopeX: number; slopeZ: number; turn: number; girth: number; r: number; g: number; b: number; order: number; late: number;
  dry: number; bloom: number; row: number; own: number;
}
/** What a plant is like, 0 to 1, and which row of its picture it wears, or 1 for flowers of the other colour. */
interface Character { dry?: number; bloom?: number; row?: number }

/** Plants of one size differ in width: this much at least, plus up to this much more. The shader uses the same numbers. */
export const GIRTH = [0.82, 0.4] as const;
/** Slopes are stored in a byte, up to this many metres per metre. The shader uses the same number. */
export const STEEPEST = 1.6;
/**
 * A place is the brink of a cliff if the land falls by more than the first number within so many metres, and all of it if by more than the second. It is only looked for
 * near the sea and near the road, where the edges of cuts are.
 */
const BRINK = { look: 5, drop: [2, 4.5], shore: -260, road: 45 } as const;
/** So many metres lie between the places where that is looked for: then it costs little. Roads further away than `far` do not count. `most` is how many places a square has. */
const LAY = { step: 4, far: 60, most: 9 * 9 };
/** The leaves of a mat are all above ground that is as even as the first number, metres, and hardly any of them from the second one on. */
const MAT = { even: 0.02, dives: 0.07 };
/** Trees that shelter a house stand less than this far from its walls. */
const ROW_REACH = 30;
const ROUND = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]] as const;
/** The last plant to go gets 0, and the first gets this: the shader needs the rest of the range to fade. */
export const firstToGo = (layer: LayerName): number => 1 - LAYERS[layer].fade;
/** How many plants of a group are left when this share of all is, 0 to 1. */
export function left({ count, tint }: PlantGroup, share: number): number {
  let [some, all] = [0, count];
  while (some < all) {
    const middle = (some + all) >> 1;
    if (tint[middle]! >>> 24 < share * 255) some = middle + 1;
    else all = middle;
  }
  return some;
}

export class Planter {
  private readonly lists = Object.fromEntries(NAMES.map((n) => [n, [] as Plant[]])) as Record<SpeciesName, Plant[]>;
  private readonly spot = {} as Spot;
  private readonly land: Land = { y: 0, gx: 0, gz: 0, steep: 0, bulge: 0 };
  private readonly site: Site = { y: 0, steep: 0, sunny: 0, shore: 0, brink: 0, road: Infinity };
  private readonly side: RoadSide = { across: 0, gap: 0, past: 0, inner: 0, outer: 0, reach: 0, rough: 0 };
  /** The road and the brinks around the current square: metres to the one, 0 to 1 for the other, every few metres. `road` tells whether there is any. */
  private lay = { x0: 0, z0: 0, n: 0, road: false };
  private readonly lays = { road: new Float32Array(LAY.most), brink: new Float32Array(LAY.most) };
  private tile!: TileData;
  /** Height of the land around the current square of trees, and the houses near it that have trees of their own. */
  private rim = 0;
  private nearHomes: Home[] = [];
  private readonly homes: Home[];

  /** `step` 2 matches the Low preset, which draws every other height of all but the finest terrain. */
  constructor(
    private readonly section: MapSection, private readonly cover: GroundCover, private readonly keepout: Keepout,
    private readonly density: number, private readonly step: 1 | 2, buildings: readonly BuildingInfo[] = [],
  ) {
    this.homes = shelteredHomes(buildings);
  }

  /** Plants a square that lies inside `tile`, the finest terrain there. */
  plant(layer: LayerName, x0: number, z0: number, tile: TileData): PlantSquare {
    const size = LAYERS[layer].square;
    this.tile = tile;
    const square: PlantSquare = { x0, z0, size, low: Infinity, high: -Infinity, groups: {} };
    if (tile.max < GROWING.spray[0]) return square; // open water
    this.cover.load(x0, z0, size, tile);
    this.keepout.enter(x0, z0, size);
    if (layer === 'trees') {
      const [x, z] = [x0 + size / 2, z0 + size / 2];
      this.rim = this.surroundings(x, z);
      this.nearHomes = this.homes.filter((h) => Math.hypot(h.x - x, h.z - z) < size + h.half + ROW_REACH);
    } else this.scout(x0, z0, size);
    const rnd = random(dice(x0 / size, z0 / size, LAYERS[layer].seed) * 4294967296);
    // trees are thinned less than the rest on lower settings: each one matters more
    const share = layer === 'trees' ? Math.sqrt(this.density) : this.density;
    const n = Math.floor((size / GROWING.gap[layer]) * Math.sqrt(share));
    const gap = size / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (layer === 'grass') {
          this.tryGrass(x0 + i * gap, z0 + j * gap, gap, rnd);
          continue;
        }
        const x = x0 + (i + rnd()) * gap;
        const z = z0 + (j + rnd()) * gap;
        this.survey(x, z);
        if (layer === 'scrub') this.tryScrub(x, z, rnd);
        else this.tryTree(x, z, rnd);
      }
    }
    for (const name of NAMES) if (SPECIES[name].layer === layer) this.pack(square, name);
    return square;
  }

  // ------------------------------------------------------------------ what grows where
  private tryScrub(x: number, z: number, rnd: () => number): void {
    const { y, steep } = this.land;
    const shore = this.section.shoreDistance(x, z);
    const alive = shelter(y, shore);
    if (alive <= 0.02) return;
    const q = this.cover.at(x, z, steep, this.spot);
    const site = this.explore(x, z, shore);
    const mat = iceMat(x, z, site, q) * smoothstep(GROWING.spray[0], 7, y);
    if (mat > 0 && rnd() < mat * 0.9) {
      // red and maroon where it is poor and dry, and in flower here and there
      const red = clamp(patches(x + 40, z, 27) * 1.5 - 0.35 + 0.3 * (rnd() - 0.5) + 0.25 * site.brink, 0, 1);
      this.add('icePlant', x, z, lerp(0.85, 1.35, rnd()), 0.15 * rnd(), rnd, { dry: red, bloom: smoothstep(0.5, 0.72, patches(x, z + 70, 15)) * 0.8 });
    }
    const hold = smoothstep(1.35, 0.8, steep); // little soil stays on steep faces
    // where the photo shows single bushes, follow it; where it is smooth, grow in clumps with gaps between
    const patch = smoothstep(0.3, 0.7, patches(x, z, GROWING.clump) * 0.65 + patches(x, z, GROWING.clump * 0.37) * 0.35);
    const follow = lerp(lerp(0.2, 1.35, patch), clamp(0.7 + 0.5 * q.darkness, 0.15, 1.5), q.tallness);
    const bushy = Math.max(q.scrub, q.thicket);
    const bush = (bushy * GROWING.scrubChance + q.grass * lerp(...GROWING.bushInGrassChance, q.tallness)) * follow * hold * alive * (1 - 0.8 * mat) * (1 + GROWING.brink * site.brink);
    const chance = rnd();
    if (chance < bush) {
      const name = bushAt(x, z, site, q, rnd());
      let size = lerp(0.42, 1.12, rnd() ** 1.5) * lerp(0.8, 1.2, clamp(q.darkness * 0.5 + 0.5, 0, 1));
      const flowering = name === 'lizardTail' || name === 'lupine' || name === 'monkeyflower';
      if (flowering) size = lerp(0.6, 1.15, rnd());
      if (name === 'coffeeberry') size *= lerp(0.65, 1.15, q.thicket);
      // the wind from the sea keeps bushes on the bluffs low
      size *= lerp(0.6, 1, bushy) * lerp(0.6, 1, alive) * lerp(lerp(0.5, 0.85, patch), 1.08, Math.max(q.tallness, q.thicket)) * (flowering ? 1.2 : 1 - 0.25 * bluff(site));
      const [dry, bloom] = [clamp(rnd() ** 2 + 0.3 * smoothstep(0.03, -0.05, q.greenness), 0, 1), clamp(0.25 + 1.2 * rnd() * patches(x, z, 9) * 1.4, 0, 1)];
      // seacliff buckwheat takes the place of lizard tail on cliffs and cuts; some lupines are lilac, all of them in one place
      const other = name === 'lizardTail' ? steep > 0.45 + 0.4 * rnd() : name === 'lupine' && patches(x - 60, z, 45) > 0.62;
      this.add(name, x, z, size, chance / bush, rnd, { dry, bloom, row: Number(other) });
      return;
    }
    const left = (chance - bush) / (1 - bush); // still an even throw between 0 and 1
    const tufts = (q.grass + q.scrub * 0.25) * GROWING.bunchgrassChance * hold * alive * (1 - mat);
    const plumes = GROWING.pampasChance * bluff(site) * smoothstep(0.25, 0.6, steep) * smoothstep(1.3, 1, steep) * smoothstep(0.62, 0.7, patches(x - 300, z, 60)) * alive;
    if (left > 1 - plumes) this.add('pampas', x, z, lerp(0.6, 1.1, rnd()), 0.1, rnd, { row: rnd() < 0.5 ? 0 : 1 });
    else if (left < tufts) this.add('bunchgrass', x, z, lerp(0.45, 1.05, rnd()), left / tufts, rnd, { row: rnd() < 0.35 + 3 * q.greenness ? 1 : 0 });
  }

  /** Grass grows several tufts to a spot, here a little square with its corner at (x0, z0). */
  private tryGrass(x0: number, z0: number, gap: number, rnd: () => number): void {
    const x = x0 + gap / 2;
    const z = z0 + gap / 2;
    this.survey(x, z);
    const { y, steep } = this.land;
    const shore = this.section.shoreDistance(x, z);
    const alive = shelter(y, shore);
    if (alive <= 0.02) return;
    const q = this.cover.at(x, z, steep, this.spot);
    const site = this.explore(x, z, shore);
    const patch = smoothstep(0.3, 0.7, patches(x, z, GROWING.clump * 0.8) * 0.6 + patches(x, z, GROWING.clump * 0.27) * 0.4);
    const verge = smoothstep(3.5, 1.5, site.road);
    const holds = smoothstep(1.2, 0.7, steep) * Math.sqrt(alive) * (1 - 0.85 * iceMat(x, z, site, q));
    const wild = (q.grass + q.scrub * 0.75) * GROWING.grassChance * lerp(0.55, 1.4, patch);
    const odds = Math.max(wild, verge * lerp(0.45, 1, patch)) * holds;
    const flowers = flowersAt(x, z, site);
    const mustard = mustardAt(x, z, site, q) * holds;
    const green = lushness(x, z, site, q);
    const tufts = Math.round(lerp(...GROWING.tuftsPerSpot, this.density));
    for (let k = 0; k < tufts; k++) {
      const chance = rnd();
      if (chance >= odds) continue;
      const tx = x0 + rnd() * gap;
      const tz = z0 + rnd() * gap;
      const kind = rnd();
      const order = chance / odds;
      if (kind < mustard) this.add('mustard', tx, tz, lerp(0.55, 1.1, rnd()), order * 0.4, rnd, { row: rnd() < 0.5 ? 0 : 1 });
      else if (kind < mustard + flowers.chance) this.add('wildflowers', tx, tz, lerp(0.7, 1.2, rnd()), order * 0.6, rnd, { row: flowers.kind });
      else this.add('grass', tx, tz, lerp(0.75, 1.5, rnd()) * lerp(0.8, 1.15, patch), order, rnd, { row: grassAt(site, green, rnd()) });
    }
  }

  private tryTree(x: number, z: number, rnd: () => number): void {
    const { y, steep } = this.land;
    if (y < GROWING.spray[0]) return;
    const q = this.cover.at(x, z, steep, this.spot);
    const shore = this.section.shoreDistance(x, z);
    // creek trees need a valley round them; the same mottled green on an open slope is tall brush
    const broad = smoothstep(0.25, 0.6, q.broadleaf) * smoothstep(-70, -130, shore) * smoothstep(GROWING.valley[0], GROWING.valley[1], this.rim - y);
    const needle = smoothstep(0.2, 0.6, q.conifer) * smoothstep(4, 8, y);
    const planted = windbreak(x, z, this.nearHomes) * smoothstep(1, 0.6, steep) * GROWING.windbreakChance;
    const chance = rnd();
    if (chance > Math.max(Math.max(broad, needle) * GROWING.treeChance, planted)) return;
    const coastal = Math.max(smoothstep(-420, -200, shore), planted);
    const name: SpeciesName = broad > Math.max(needle, planted) ? 'alder' : rnd() < lerp(0.35, 0.92, coastal) ? 'cypress' : 'pine';
    // trees at the windy edge of the bluff stay low
    this.add(name, x, z, lerp(0.55, 1.08, rnd()) * lerp(1, 0.75, smoothstep(-110, -30, shore)), 0.5 + chance / 2, rnd);
  }

  /** Applies the keep-out rules and notes the plant. A low `order` lets it survive longer with distance. */
  private add(name: SpeciesName, x: number, z: number, size: number, order: number, rnd: () => number, { dry = 0, bloom = 0, row = 0 }: Character = {}): void {
    const s = SPECIES[name];
    const turn = rnd();
    const girth = rnd();
    const own = rnd();
    if (s.layer !== 'trees') size *= lerp(GROWING.sparseSize, 1, this.density);
    let radius = s.radius * size * (GIRTH[0] + GIRTH[1] * girth);
    const herb = s.layer === 'grass';
    const creeping = herb || name === 'bunchgrass';
    const side = this.keepout.roadside(x, z, herb ? 0 : radius, this.side, herb);
    if (!side) return;
    if (side.gap < 30) {
      const room = Math.max(side.gap, side.grown ?? 0) - (creeping ? 0.08 : GROWING.roadGap);
      if (room <= 0) return;
      // plants never reach over the gravel, and road crews keep grass and bushes beside it low
      const fits = creeping ? 0.42 + room * 0.3 : Math.min(room / radius, s.layer === 'trees' ? 1 : (0.5 + room * 0.45) / (s.height * size));
      if (fits < 0.4) return;
      const low = herb && side.gap < GROWING.railGap ? GROWING.weedHeight / (s.height * size) : 1;
      size *= Math.min(1, fits, low);
      radius *= Math.min(1, fits, low);
    }
    const { gx, gz, bulge } = this.land;
    const ground = this.height(x, z);
    // The strip beside the gravel can lie well above the terrain. Elsewhere sink plants into humps, the wider the
    // deeper, or their edges would hang in the air; the hump was measured 1.5 m around the spot.
    const strip = side.gap < 0 ? side.inner : side.past < Infinity ? vergeHeight(side.inner, side.outer, side.past, side.reach, ground) + side.rough : -Infinity;
    const level = strip > ground + 0.1;
    const under = strip > ground ? 0 : bulge * Math.min(1, (radius / 1.5) ** 2); // so much of the hump, or of a hollow if it is below 0, lies under the plant
    const y = strip > ground ? strip : ground - Math.max(0, under);
    if (this.keepout.blocks(x, y, z, radius, s.height * size)) return;
    // where the ground is not even, the leaves of a mat dive into it, and the flowers above them would lie on bare rock
    if (s.hug === 1) bloom *= 1 - smoothstep(MAT.even, MAT.dives, Math.abs(under));
    const q = this.spot;
    const dim = Math.min(1, GROWING.palest[s.layer] / Math.max(1, q.r * 0.3 + q.g * 0.59 + q.b * 0.11));
    this.lists[name].push({
      x, y: y - (s.layer === 'trees' ? 0.25 : (creeping ? 0.03 : 0.08) * s.height * size), z, size, girth, turn: name === 'cypress' ? downwind(turn) : turn,
      slopeX: level ? 0 : gx, slopeZ: level ? 0 : gz,
      r: q.r * dim, g: q.g * dim, b: q.b * dim, order: order * 0.6 + (1 - Math.min(size, 1)) * 0.4, dry, bloom, row, own,
      late: herb ? lerp(GROWING.beside.turn, 1, smoothstep(...GROWING.beside.road, side.across)) : 1,
    });
  }

  // ------------------------------------------------------------------ ground
  /** Finds out where the road and the brinks of cliffs are, every few metres of the square. */
  private scout(x0: number, z0: number, size: number): void {
    const n = size / LAY.step + 1;
    const near = this.keepout.nearRoad;
    this.lay = { x0, z0, n, road: near };
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const x = x0 + i * LAY.step;
      const z = z0 + j * LAY.step;
      const road = (this.lays.road[k] = near ? Math.min(LAY.far, this.keepout.beyond(x, z)) : LAY.far);
      this.lays.brink[k] = road < BRINK.road || this.section.shoreDistance(x, z) > BRINK.shore ? this.brinkAt(x, z) : 0;
    }
  }

  private brinkAt(x: number, z: number): number {
    const here = this.around(x, z);
    if (here < BRINK.drop[0]) return 0;
    let least = here;
    let climb = 0;
    for (const [dx, dz] of ROUND) {
      const there = this.around(x + dx * BRINK.look, z + dz * BRINK.look);
      least = Math.min(least, there);
      if (there < Infinity) climb = Math.max(climb, there - here);
    }
    // on an even slope the land falls on one side as much as it climbs on the other
    return smoothstep(BRINK.drop[0], BRINK.drop[1], here - least - 0.7 * climb);
  }

  /** The lie of the land at a spot that has been surveyed. */
  private explore(x: number, z: number, shore: number): Site {
    const { land, site, lay, lays } = this;
    site.y = land.y;
    site.steep = land.steep;
    // the sun of the afternoon stands in the south-west
    site.sunny = land.steep > 0.05 ? ((land.gx * 0.64 - land.gz * 0.77) / land.steep) * Math.min(1, land.steep / 0.3) : 0;
    site.shore = shore;
    const u = clamp((x - lay.x0) / LAY.step, 0, lay.n - 1.001);
    const v = clamp((z - lay.z0) / LAY.step, 0, lay.n - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const k = j * lay.n + i;
    const between = (a: Float32Array) => lerp(lerp(a[k]!, a[k + 1]!, u - i), lerp(a[k + lay.n]!, a[k + lay.n + 1]!, u - i), v - j);
    site.brink = between(lays.brink);
    site.road = lay.road ? between(lays.road) : Infinity;
    return site;
  }

  /** Height of the land at a place that may lie on the next tile. */
  private around(x: number, z: number): number {
    const t = this.tile;
    if (x >= t.x0 && z >= t.z0 && x < t.x0 + t.size && z < t.z0 + t.size) return this.height(x, z);
    const next = this.section.finestTile(x, z);
    return next ? sampleTile(this.section.manifest.terrain.cells, next.spacing, next.heights, (x - next.x0) / next.spacing, (z - next.z0) / next.spacing).height : Infinity;
  }

  /** Measures the ground at a spot and 1.5 m to each side of it. */
  private survey(x: number, z: number): void {
    const e = this.height(x + 1.5, z);
    const w = this.height(x - 1.5, z);
    const n = this.height(x, z - 1.5);
    const s = this.height(x, z + 1.5);
    const { land } = this;
    land.y = this.height(x, z);
    land.gx = (e - w) / 3;
    land.gz = (s - n) / 3;
    land.steep = Math.sqrt(land.gx * land.gx + land.gz * land.gz);
    land.bulge = land.y - (e + w + n + s) / 4;
  }

  /** Average height of the land 120 and 200 m away: well above you in a valley, below you on a hill. */
  private surroundings(x: number, z: number): number {
    const { cells } = this.section.manifest.terrain;
    let sum = 0;
    let count = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 4;
      const px = x + Math.cos(a) * (k < 8 ? 120 : 200);
      const pz = z + Math.sin(a) * (k < 8 ? 120 : 200);
      const t = this.section.finestTile(px, pz);
      if (!t) continue;
      sum += sampleTile(cells, t.spacing, t.heights, (px - t.x0) / t.spacing, (pz - t.z0) / t.spacing).height;
      count++;
    }
    return count ? sum / count : 0;
  }

  /** Height of the ground as it is drawn: the same triangles as src/map/tileMesh.ts. */
  private height(x: number, z: number): number {
    const t = this.tile;
    const cells = this.section.manifest.terrain.cells;
    const k = t.level === 0 ? 1 : this.step;
    const w = cells + 3;
    const u = (x - t.x0) / (t.spacing * k);
    const v = (z - t.z0) / (t.spacing * k);
    const c = clamp(Math.floor(u), 0, cells / k - 1);
    const r = clamp(Math.floor(v), 0, cells / k - 1);
    const fu = u - c;
    const fv = v - r;
    const o = (r * k + 1) * w + c * k + 1;
    const h = t.heights;
    const ne = h[o + k]!;
    const sw = h[o + w * k]!;
    if (fu + fv <= 1) return h[o]! + (ne - h[o]!) * fu + (sw - h[o]!) * fv;
    const se = h[o + w * k + k]!;
    return se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
  }

  // ------------------------------------------------------------------ packing
  private pack(square: PlantSquare, name: SpeciesName): void {
    const list = this.lists[name];
    if (!list.length) return;
    list.sort((p, q) => p.order - q.order);
    const count = list.length;
    list.forEach((p, k) => (p.order = ((k + 0.5) / count) * p.late));
    list.sort((p, q) => p.order - q.order);
    const first = firstToGo(SPECIES[name].layer);
    const place = new Float32Array(count * 4);
    const look = new Uint8Array(count * 4);
    const tint = new Uint8Array(count * 4);
    const own = new Uint8Array(count * 4);
    const skyline = [new Uint8Array(count * 4), new Uint8Array(count * 4)] as const;
    const { height } = SPECIES[name];
    for (let k = 0, o = 0; k < count; k++, o += 4) {
      const p = list[k]!;
      place[o] = p.x - square.x0;
      place[o + 1] = p.y;
      place[o + 2] = p.z - square.z0;
      place[o + 3] = p.size;
      look[o] = slopeByte(p.slopeX);
      look[o + 1] = slopeByte(p.slopeZ);
      look[o + 2] = p.turn * 255.99;
      look[o + 3] = p.girth * 255.99;
      tint[o] = p.r;
      tint[o + 1] = p.g;
      tint[o + 2] = p.b;
      tint[o + 3] = p.order * first * 255;
      own[o] = p.dry * 255.99;
      own[o + 1] = p.bloom * 255.99;
      own[o + 2] = p.row;
      own[o + 3] = p.own * 255.99;
      const seen = this.skylineAt(p.x, p.z);
      for (let m = 0; m < 4; m++) {
        skyline[0][o + m] = this.tile.attributes.skyline[seen + m]!;
        skyline[1][o + m] = this.tile.attributes.skyline[seen + 4 + m]!;
      }
      if (p.y < square.low) square.low = p.y;
      if (p.y + height * p.size > square.high) square.high = p.y + height * p.size;
    }
    const [a, b, c, d, e] = [look, tint, own, ...skyline].map((bytes) => new Uint32Array(bytes.buffer)) as [Uint32Array, Uint32Array, Uint32Array, Uint32Array, Uint32Array];
    square.groups[name] = { count, place, look: a, tint: b, own: c, skylineA: d, skylineB: e };
    list.length = 0;
  }

  /** Where in the list of its tile the skyline of the closest grid point begins. */
  private skylineAt(x: number, z: number): number {
    const { x0, z0, spacing } = this.tile;
    const { cells } = this.section.manifest.terrain;
    const nearest = (metres: number) => clamp(Math.round(metres / spacing), 0, cells);
    return (nearest(z - z0) * (cells + 1) + nearest(x - x0)) * AROUND;
  }
}

/** 0 where waves and salt spray kill everything, 1 where plants grow freely: high up, or well inland. */
function shelter(y: number, shore: number): number {
  if (y < GROWING.spray[0]) return 0;
  return Math.max(smoothstep(GROWING.spray[0], GROWING.spray[1], y), smoothstep(-60, -180, shore));
}

const slopeByte = (v: number): number => Math.round((clamp(v / STEEPEST, -1, 1) * 0.5 + 0.5) * 255);

/** Cypresses lean away from the sea wind, give or take. The model leans towards +Z. */
function downwind(turn: number): number {
  const heading = GROWING.windHeading + (turn - 0.5) * 70;
  return (((180 - heading) / 360) % 1 + 1) % 1;
}
