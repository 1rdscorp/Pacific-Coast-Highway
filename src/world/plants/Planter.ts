/**
 * Decides which plants stand in a square of land, always the same ones for the same square.
 *
 * Each square is covered with a jittered grid of spots. At every spot the ground cover sets the odds,
 * a dice throw decides, and the keep-out rules have the last word.
 */
import { clamp, lerp, random, smoothstep } from '../../core/math';
import type { MapSection, TileData } from '../../map/MapSection';
import { sampleTile } from '../../map/tileMesh';
import { vergeHeight } from '../../map/vergeShape';
import type { GroundCover, Spot } from './GroundCover';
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
}

export interface PlantSquare {
  x0: number; z0: number; size: number;
  low: number; high: number;
  groups: Partial<Record<SpeciesName, PlantGroup>>;
}

/** The ground at one spot: height, rise per metre towards +x and +z, steepness, and how far it bulges up. */
interface Land { y: number; gx: number; gz: number; steep: number; bulge: number }
interface Plant { x: number; y: number; z: number; size: number; slopeX: number; slopeZ: number; turn: number; girth: number; r: number; g: number; b: number; order: number }

/** Plants of one size differ in width: this much at least, plus up to this much more. The shader uses the same numbers. */
export const GIRTH = [0.82, 0.4] as const;
/** Slopes are stored in a byte, up to this many metres per metre. The shader uses the same number. */
export const STEEPEST = 1.6;
/** The last plant to go gets 0, the first gets this; the shader needs the rest of the range to fade. */
export const LAST_RANK = 0.88;

export class Planter {
  private readonly lists = Object.fromEntries(NAMES.map((n) => [n, [] as Plant[]])) as Record<SpeciesName, Plant[]>;
  private readonly spot = {} as Spot;
  private readonly land: Land = { y: 0, gx: 0, gz: 0, steep: 0, bulge: 0 };
  private readonly side: RoadSide = { gap: 0, past: 0, inner: 0, outer: 0 };
  private tile!: TileData;
  /** Height of the land around the current square of trees. */
  private rim = 0;

  /** `step` 2 matches the Low preset, which draws every other height of all but the finest terrain. */
  constructor(
    private readonly section: MapSection, private readonly cover: GroundCover, private readonly keepout: Keepout,
    private readonly density: number, private readonly step: 1 | 2,
  ) {}

  /** Plants a square that lies inside `tile`, the finest terrain there. */
  plant(layer: LayerName, x0: number, z0: number, tile: TileData): PlantSquare {
    const size = LAYERS[layer].square;
    this.tile = tile;
    const square: PlantSquare = { x0, z0, size, low: Infinity, high: -Infinity, groups: {} };
    if (tile.max < GROWING.spray[0]) return square; // open water
    this.cover.load(x0, z0, size, tile);
    this.keepout.enter(x0, z0, size);
    if (layer === 'trees') this.rim = this.surroundings(x0 + size / 2, z0 + size / 2);
    const rnd = random(hash(x0 / size, z0 / size) * 4294967296 + LAYERS[layer].seed);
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
    const hold = smoothstep(1.35, 0.8, steep); // little soil stays on steep faces
    // where the photo shows single bushes, follow it; where it is smooth, grow in clumps with gaps between
    const patch = smoothstep(0.3, 0.7, patches(x, z, GROWING.clump) * 0.65 + patches(x, z, GROWING.clump * 0.37) * 0.35);
    const follow = lerp(lerp(0.2, 1.35, patch), clamp(0.7 + 0.5 * q.darkness, 0.15, 1.5), q.tallness);
    const bushy = Math.max(q.scrub, q.thicket);
    const bush = (bushy * GROWING.scrubChance + q.grass * GROWING.bushInGrassChance) * follow * hold * alive;
    const chance = rnd();
    if (chance < bush) {
      const tall = Math.max(q.thicket, smoothstep(0.1, 0.17, q.greenness) * 0.4);
      const grey = smoothstep(0.075, 0, q.greenness);
      const kind = rnd();
      const name: SpeciesName = kind < tall * 0.85 ? 'coffeeberry' : kind < lerp(0.12, 0.72, grey) + tall * 0.2 ? 'sagebrush' : 'coyoteBrush';
      let size = lerp(0.42, 1.12, rnd() ** 1.5) * lerp(0.8, 1.2, clamp(q.darkness * 0.5 + 0.5, 0, 1));
      if (name === 'coffeeberry') size *= lerp(0.65, 1.15, q.thicket);
      size *= lerp(0.6, 1, bushy) * lerp(0.6, 1, alive) * lerp(lerp(0.5, 0.85, patch), 1.08, Math.max(q.tallness, q.thicket));
      this.add(name, x, z, size, chance / bush, rnd);
      return;
    }
    const left = (chance - bush) / (1 - bush); // still an even throw between 0 and 1
    const tufts = (q.grass + q.scrub * 0.25) * GROWING.bunchgrassChance * hold * alive;
    const mats = y > 4 ? GROWING.icePlantChance * (1 - q.scrub * 0.6) * (1 - q.bare) * smoothstep(-160, -60, shore) * smoothstep(0.8, 0.4, steep) : 0;
    if (left < tufts) this.add('bunchgrass', x, z, lerp(0.45, 1.05, rnd()), left / tufts, rnd);
    else if (left < tufts + mats) this.add('icePlant', x, z, lerp(0.5, 1.1, rnd()), 0.2, rnd);
  }

  /** Grass grows several tufts to a spot, here a little square with its corner at (x0, z0). */
  private tryGrass(x0: number, z0: number, gap: number, rnd: () => number): void {
    const x = x0 + gap / 2;
    const z = z0 + gap / 2;
    this.survey(x, z);
    const { y, steep } = this.land;
    const alive = shelter(y, this.section.shoreDistance(x, z));
    if (alive <= 0.02) return;
    const q = this.cover.at(x, z, steep, this.spot);
    const patch = smoothstep(0.3, 0.7, patches(x, z, GROWING.clump * 0.8) * 0.6 + patches(x, z, GROWING.clump * 0.27) * 0.4);
    const odds = (q.grass + q.scrub * 0.6) * GROWING.grassChance * lerp(0.09, 1.45, patch) * smoothstep(1.2, 0.7, steep) * Math.sqrt(alive);
    for (let k = 0; k < GROWING.tuftsPerSpot; k++) {
      const chance = rnd();
      if (chance >= odds) continue;
      const tx = x0 + rnd() * gap;
      const tz = z0 + rnd() * gap;
      this.add('grass', tx, tz, lerp(0.4, 1.15, rnd()) * lerp(0.65, 1.1, patch), chance / odds, rnd);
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
    const chance = rnd();
    if (chance > Math.max(broad, needle) * GROWING.treeChance) return;
    const coastal = smoothstep(-420, -200, shore);
    const name: SpeciesName = broad > needle ? 'alder' : rnd() < lerp(0.35, 0.92, coastal) ? 'cypress' : 'pine';
    // trees at the windy edge of the bluff stay low
    this.add(name, x, z, lerp(0.55, 1.08, rnd()) * lerp(1, 0.75, smoothstep(-110, -30, shore)), 0.5 + chance / 2, rnd);
  }

  /** Applies the keep-out rules and notes the plant. A low `order` lets it survive longer with distance. */
  private add(name: SpeciesName, x: number, z: number, size: number, order: number, rnd: () => number): void {
    const s = SPECIES[name];
    const turn = rnd();
    const girth = rnd();
    if (s.layer !== 'trees') size *= lerp(GROWING.sparseSize, 1, this.density);
    let radius = s.radius * size * (GIRTH[0] + GIRTH[1] * girth);
    const side = this.keepout.roadside(x, z, name === 'grass' ? 0 : radius, this.side);
    if (!side) return;
    if (side.gap < 30) {
      const creeps = name === 'grass' || name === 'bunchgrass';
      const room = side.gap - (creeps ? 0.08 : GROWING.roadGap);
      if (room <= 0) return;
      // plants never reach over the gravel, and road crews keep grass and bushes beside it low
      const fits = creeps ? 0.45 + room * 0.4 : Math.min(room / radius, s.layer === 'trees' ? 1 : (0.5 + room * 0.45) / (s.height * size));
      if (fits < 0.4) return;
      size *= Math.min(1, fits);
      radius *= Math.min(1, fits);
    }
    const { gx, gz, bulge } = this.land;
    const ground = this.height(x, z);
    // The strip beside the gravel can lie well above the terrain. Elsewhere sink plants into humps, the wider the
    // deeper, or their edges would hang in the air; the hump was measured 1.5 m around the spot.
    const strip = side.past < Infinity ? vergeHeight(side.inner, side.outer, side.past, this.section.road.verge, ground) : -Infinity;
    const level = strip > ground + 0.1;
    const y = strip > ground ? strip : ground - Math.max(0, bulge) * Math.min(1, (radius / 1.5) ** 2);
    if (this.keepout.blocks(x, y, z, radius, s.height * size)) return;
    const q = this.spot;
    const dim = Math.min(1, GROWING.palest[s.layer] / Math.max(1, q.r * 0.3 + q.g * 0.59 + q.b * 0.11));
    this.lists[name].push({
      x, y: y - (s.layer === 'trees' ? 0.25 : 0.08 * s.height * size), z, size, girth, turn: name === 'cypress' ? downwind(turn) : turn,
      slopeX: level ? 0 : gx, slopeZ: level ? 0 : gz,
      r: q.r * dim, g: q.g * dim, b: q.b * dim, order: order * 0.6 + (1 - Math.min(size, 1)) * 0.4,
    });
  }

  // ------------------------------------------------------------------ ground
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
    const place = new Float32Array(count * 4);
    const look = new Uint8Array(count * 4);
    const tint = new Uint8Array(count * 4);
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
      tint[o + 3] = ((k + 0.5) / count) * LAST_RANK * 255;
      if (p.y < square.low) square.low = p.y;
      if (p.y + height * p.size > square.high) square.high = p.y + height * p.size;
    }
    square.groups[name] = { count, place, look: new Uint32Array(look.buffer), tint: new Uint32Array(tint.buffer) };
    list.length = 0;
  }
}

/** 0 where waves and salt spray kill everything, 1 where plants grow freely: high up, or well inland. */
function shelter(y: number, shore: number): number {
  if (y < GROWING.spray[0]) return 0;
  return Math.max(smoothstep(GROWING.spray[0], GROWING.spray[1], y), smoothstep(-60, -180, shore));
}

const slopeByte = (v: number): number => Math.round((clamp(v / STEEPEST, -1, 1) * 0.5 + 0.5) * 255);

/** Smooth random hills from 0 to 1, about `size` metres apart, the same on every visit. */
function patches(x: number, z: number, size: number): number {
  const i = Math.floor(x / size);
  const j = Math.floor(z / size);
  const u = smoothstep(0, 1, x / size - i);
  const v = smoothstep(0, 1, z / size - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

function hash(i: number, j: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Cypresses lean away from the sea wind, give or take. The model leans towards +Z. */
function downwind(turn: number): number {
  const heading = GROWING.windHeading + (turn - 0.5) * 70;
  return (((180 - heading) / 360) % 1 + 1) % 1;
}
