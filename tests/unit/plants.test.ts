import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { decodeHeights, decodeMaterials, openPack } from '../../src/map/decode';
import { Ground } from '../../src/map/Ground';
import { growsFrom } from '../../src/map/roadEdge';
import type { MapSection, TileData } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { buildTileAttributes } from '../../src/map/tileMesh';
import { GroundCover, type PhotoReader, type Spot } from '../../src/world/plants/GroundCover';
import { Keepout } from '../../src/world/plants/Keepout';
import { shelteredHomes } from '../../src/world/plants/habitats';
import { GIRTH, Planter, type PlantSquare } from '../../src/world/plants/Planter';
import { STANDS_GLSL } from '../../src/world/plants/PlantMaterial';
import { GROWING, LAYERS, SPECIES, type LayerName, type SpeciesName } from '../../src/world/plants/species';
import { features, loadRoad, manifest, readBuffer, SECTION_DIR } from './helpers';
import { functionsOf } from './runShader';

const CELLS = 128;

interface Standing { name: SpeciesName; x: number; y: number; z: number; radius: number; height: number }

/** A photo that is lush everywhere, so only the keep-out rules hold plants back: creek forest, dark pines, meadow. */
const jungle: PhotoReader = (x0, z0, metres) => {
  const rgba = new Uint8ClampedArray(metres * metres * 4);
  const kinds = [[92, 110, 80], [78, 82, 76], [128, 122, 82]];
  const colour = kinds[Math.abs(Math.floor(x0 / 64) + Math.floor(z0 / 64)) % 3]!;
  for (let k = 0; k < metres * metres; k++) {
    const v = ((k * 7919) % 13) / 13 < 0.4 ? 0.75 : 1.12;
    rgba.set([colour[0]! * v, colour[1]! * v, colour[2]! * v, 255], k * 4);
  }
  return { rgba, level: 1 };
};

describe('ground cover', () => {
  it('compares a spot with its real surroundings, whatever size of square was read before', () => {
    const bright = (x: number, z: number) => Math.floor(120 + 60 * Math.sin(x * 1.7) + 40 * Math.cos(z * 2.3 + x));
    const read: PhotoReader = (x0, z0, metres) => {
      const rgba = new Uint8ClampedArray(metres * metres * 4);
      for (let k = 0; k < metres * metres; k++) rgba.set([...Array(3).fill(bright(x0 + (k % metres), z0 + Math.floor(k / metres))), 255], k * 4);
      return { rgba, level: 1 };
    };
    const cover = new GroundCover(CELLS, read);
    const tile = { x0: 0, z0: 0, spacing: 1, attributes: { ground: new Uint8Array(129 * 129 * 4) } } as unknown as TileData;
    const average = (x: number, z: number, reach: number, f: (x: number, z: number) => number) => {
      let sum = 0;
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) sum += f(x + i, z + j);
      return sum / (2 * reach + 1) ** 2;
    };
    for (const [x0, z0, size] of [[0, 0, 32], [16, 48, 16], [64, 0, 64], [32, 64, 32]] as const) {
      cover.load(x0, z0, size, tile);
      for (const [x, z] of [[x0, z0], [x0 + size - 1, z0 + size - 1], [x0 + 5, z0 + 9]] as const) {
        const mottled = Math.sqrt(average(x, z, 4, (a, b) => (bright(a, b) - average(a, b, 2, bright)) ** 2));
        const expected = Math.max(-2, Math.min(2, (average(x, z, 4, bright) - bright(x, z)) / Math.max(mottled, 3)));
        expect(cover.at(x + 0.5, z + 0.5, 0, {} as Spot).darkness).toBeCloseTo(expected, 4);
      }
    }
  });
});

describe('plants', () => {
  let road: RoadPath;
  let tiles: Map<string, TileData>;
  let section: MapSection;
  let planter: Planter;
  let ground: Ground;
  const known = features();
  const squares: PlantSquare[] = [];
  const all: Standing[] = [];

  const plantAt = (layer: LayerName, x: number, z: number, by = planter): PlantSquare | null => {
    const n = LAYERS[layer].square;
    const x0 = Math.floor(x / n) * n;
    const z0 = Math.floor(z / n) * n;
    const tile = tiles.get(`${Math.floor(x0 / CELLS)}/${Math.floor(z0 / CELLS)}`);
    return tile ? by.plant(layer, x0, z0, tile) : null;
  };

  beforeAll(async () => {
    road = await loadRoad();
    const m = manifest();
    tiles = new Map();
    for (const info of m.terrain.packs.filter((p) => p.ring === 'near')) {
      const p = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
      for (const t of p.tiles.filter((q) => q.l === 0)) {
        const heights = await decodeHeights(p, t, CELLS);
        const attributes = buildTileAttributes(CELLS, 1, heights, await decodeMaterials(p, t, CELLS), t.base, t.step, null);
        attributes.ground.forEach((_, k) => (attributes.ground[k] = k % 4 === 3 ? 255 : 0)); // green all over, no rock or sand
        tiles.set(`${t.i}/${t.j}`, { key: '', level: 0, i: t.i, j: t.j, x0: t.i * CELLS, z0: t.j * CELLS, size: CELLS, spacing: 1, min: attributes.min, max: attributes.max, heights, attributes, photo: null });
      }
    }
    section = { manifest: m, road, byways: [], creeks: [], shoreDistance: () => -300, finestTile: (x: number, z: number) => tiles.get(`${Math.floor(x / CELLS)}/${Math.floor(z / CELLS)}`) } as unknown as MapSection;
    ground = new Ground(section);
    planter = new Planter(section, new GroundCover(CELLS, jungle), new Keepout(road, known), 1, 1);
    // every square the road touches, plus the ones beside it
    const done = new Set<string>();
    for (const layer of ['scrub', 'grass', 'trees'] as const) {
      const n = LAYERS[layer].square;
      for (let s = 0; s <= road.length; s += layer === 'grass' ? 60 : 12) for (const d of [-24, -9, 0, 9, 24]) {
        const p = road.offset(s, d);
        const key = `${layer} ${Math.floor(p.x / n)} ${Math.floor(p.z / n)}`;
        if (done.has(key)) continue;
        done.add(key);
        const q = plantAt(layer, p.x, p.z);
        if (!q) continue;
        squares.push(q);
        for (const [name, g] of Object.entries(q.groups) as [SpeciesName, NonNullable<PlantSquare['groups'][SpeciesName]>][]) {
          for (let k = 0; k < g.count; k++) {
            const size = g.place[k * 4 + 3]!;
            all.push({ name, x: q.x0 + g.place[k * 4]!, y: g.place[k * 4 + 1]!, z: q.z0 + g.place[k * 4 + 2]!, radius: SPECIES[name].radius * size * (GIRTH[0] + (GIRTH[1] * (g.look[k]! >>> 24)) / 255), height: SPECIES[name].height * size });
          }
        }
      }
    }
  }, 300000);

  it('cover the land beside the whole road', () => {
    expect(squares.length).toBeGreaterThan(2000);
    expect(all.length).toBeGreaterThan(200000);
    for (const name of ['coyoteBrush', 'coffeeberry', 'grass', 'wildflowers', 'mustard', 'cypress'] as const) expect(all.some((p) => p.name === name), name).toBe(true);
  });

  it('shelter most houses that stand alone from the sea wind, with a few trees each, where the photo shows bare meadow', () => {
    const meadow: PhotoReader = (_, __, metres) => ({ rgba: new Uint8ClampedArray(metres * metres * 4).map((_, k) => [138, 130, 88, 255][k % 4]!), level: 1 });
    const cover = new GroundCover(CELLS, meadow);
    const [with_, without] = [known.buildings, []].map((houses) => new Planter(section, cover, new Keepout(road, known), 1, 1, houses));
    const homes = shelteredHomes(known.buildings);
    expect(homes.length).toBeGreaterThan(known.buildings.length * 0.3);
    expect(homes.length).toBeLessThan(known.buildings.length * 0.7);
    // only the land along the road is known here as well as the game knows it
    const near = homes.filter((h) => [0, h.half + 12].every((ahead) => tiles.has(`${Math.floor((h.x - 0.82 * ahead) / CELLS)}/${Math.floor((h.z - 0.57 * ahead) / CELLS)}`)));
    const trees = near.map((h) => {
      let n = 0;
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
        const at = [h.x + i * 64, h.z + j * 64] as const;
        expect(Object.keys(plantAt('trees', ...at, without)?.groups ?? {})).toEqual([]);
        for (const g of Object.values(plantAt('trees', ...at, with_)?.groups ?? {})) for (let k = 0; k < g.count; k++) {
          const [x, z] = [Math.floor(at[0] / 64) * 64 + g.place[k * 4]! - h.x, Math.floor(at[1] / 64) * 64 + g.place[k * 4 + 2]! - h.z];
          if (Math.hypot(x, z) < h.half + 26 && 0.82 * x + 0.57 * z < 0) n++; // the wind comes from the north-west, where x and z are less
        }
      }
      return n;
    });
    expect(trees.length).toBeGreaterThan(5);
    expect(Math.max(...trees)).toBeLessThanOrEqual(12);
    expect(trees.filter((n) => n >= 3).length, trees.join(' ')).toBeGreaterThan(0.7 * trees.length);
  });

  it('never stand on the road, a pullout or a bridge, nor reach over them; only weeds grow on shoulders where nobody stops', () => {
    let nearest = Infinity;
    let weeds = 0;
    for (const p of all) {
      const at = road.locate(p.x, p.z, 40);
      if (!at || at.s <= 0 || at.s >= road.length) continue; // past the ends there is no road
      if (road.isBridge(at.s)) {
        if (Math.abs(at.d) - p.radius < 5) throw new Error(`${p.name} on the bridge at ${at.s.toFixed(0)}`);
        continue;
      }
      const gap = Math.abs(at.d) - road.edge(at.s, at.d);
      if (gap < 0 && SPECIES[p.name].layer === 'grass') {
        const bare = Math.min(...[-1.5, 0, 1.5].map((q) => growsFrom(road, at.s + q, at.d))) - Math.abs(at.d);
        if (bare > 0.06) throw new Error(`${p.name} at s ${at.s.toFixed(1)}, d ${at.d.toFixed(2)} stands ${bare.toFixed(2)} m inside the bare strip`);
        if (p.height > 0.65) throw new Error(`${p.name} on the shoulder at s ${at.s.toFixed(1)} is ${p.height.toFixed(2)} m tall`);
        weeds++;
        continue;
      }
      nearest = Math.min(nearest, gap);
      const creeps = SPECIES[p.name].layer === 'grass' || p.name === 'bunchgrass';
      if (gap < (creeps ? 0 : p.radius)) throw new Error(`${p.name} at s ${at.s.toFixed(1)}, d ${at.d.toFixed(2)} is only ${gap.toFixed(2)} m from the gravel, radius ${p.radius.toFixed(2)}`);
    }
    expect(nearest).toBeLessThan(0.4); // and grass does creep right up to the edge
    expect(weeds).toBeGreaterThan(5000);
  });

  it('take along how high the land stands against the sky where they grow, so that a tree on the shaded side of a hill is in the shade like the hill', () => {
    /** From the east by way of the south, as map/openness.ts looks around. These tiles have no coarser ones above them, so it is one step that they look. */
    const ways = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
    let [looked, high, off] = [0, 0, 0];
    for (const q of squares.filter((_, k) => k % 40 === 0)) for (const g of Object.values(q.groups)) for (let k = 0; k < g.count; k += 9) {
      const [x, z] = [Math.round(q.x0 + g.place[k * 4]!), Math.round(q.z0 + g.place[k * 4 + 2]!)];
      const bare = (u: number, v: number) => Math.max(0, ground.terrain(u, v)?.height ?? 0); // the road and its shoulders lie on top of that
      const here = bare(x, z);
      const seen = new Uint8Array(Uint32Array.of(g.skylineA[k]!, g.skylineB[k]!).buffer);
      for (const [d, [east, south]] of ways.entries()) {
        const rise = Math.max(0, bare(x + east, z + south) - here) / Math.hypot(east, south);
        const sine = rise / Math.hypot(1, rise);
        looked++;
        high += Number(sine > 0.3);
        off += Number(Math.abs(seen[d]! / 255 - sine) > 0.01);
      }
    }
    expect(looked).toBeGreaterThan(5000);
    expect(high / looked, 'places in front of a slope').toBeGreaterThan(0.1);
    expect(off / looked, 'skylines that are something else').toBeLessThan(0.005);
  });

  it('leave guardrails clear', () => {
    for (const p of all) {
      const at = road.locate(p.x, p.z, 12);
      if (!at || road.isBridge(at.s)) continue;
      const gap = Math.abs(at.d) - road.edge(at.s, at.d);
      if (gap > GROWING.railGap - 0.05) continue;
      if (SPECIES[p.name].layer === 'grass' && growsFrom(road, at.s, at.d) < Infinity) { // low weeds stand under the rail where they reach the asphalt
        if (p.height > 0.65) throw new Error(`${p.name} hides the guardrail at ${at.s.toFixed(0)}: it is ${p.height.toFixed(2)} m tall`);
        continue;
      }
      const side = at.d < 0 ? 'l' : 'r';
      const railed = known.guardrails.some((g) => g.side === side && at.s > g.s0 + 1 && at.s < g.s1 - 1);
      if (railed) throw new Error(`${p.name} is ${gap.toFixed(2)} m from the gravel behind the guardrail at ${at.s.toFixed(0)}`);
    }
  });

  it('never hide a sign from the drivers it is for', () => {
    const cells = new Map<string, Standing[]>();
    for (const p of all) {
      const key = `${Math.floor(p.x / 8)} ${Math.floor(p.z / 8)}`;
      const list = cells.get(key);
      if (list) list.push(p);
      else cells.set(key, [p]);
    }
    for (const { x: signX, y: signY, z: signZ, s, face, plates } of known.signs) {
      for (const back of [20, 35, 50, 65]) {
        const eye = road.offset(Math.min(Math.max(s - back * face, 0), road.length), 1.8 * face);
        const [ex, ey, ez] = [eye.x, eye.y + 1.15, eye.z];
        const steps = 60;
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const x = signX + (ex - signX) * t;
          const y = signY + 1.5 + (ey - signY - 1.5) * t; // the middle of a small sign
          const z = signZ + (ez - signZ) * t;
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
            for (const p of cells.get(`${Math.floor(x / 8) + i} ${Math.floor(z / 8) + j}`) ?? []) {
              const hidden = p.y + p.height > y && Math.hypot(p.x - x, p.z - z) < p.radius;
              if (hidden) throw new Error(`${p.name} hides the ${plates[0]} sign at ${s} from ${back} m`);
            }
          }
        }
      }
    }
  }, 300000);

  it('stand on the ground that is drawn, never above it', () => {
    let deepest = 0;
    for (let k = 0; k < all.length; k += 7) {
      const p = all[k]!;
      const at = road.locate(p.x, p.z, 25);
      if (at && road.isBridge(at.s)) continue;
      const floating = p.y - ground.sample(p.x, p.z)!.height;
      // the strip beside the gravel ends in a step of up to 0.3 m where the survey is rough: allow for it right there
      const onStep = at !== null && Math.abs(Math.abs(at.d) - road.edge(at.s, at.d) - road.verge) < 0.1;
      if (floating > (onStep ? 0.3 : 0.03)) throw new Error(`${p.name} floats ${floating.toFixed(2)} m above the ground at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      deepest = Math.max(deepest, -floating);
    }
    expect(deepest).toBeLessThan(2.5);
  });

  it('mats of ice plant bloom only where their leaves lie on the ground, and not under it', () => {
    const bySea = new Planter({ ...section, shoreDistance: () => -60 } as unknown as MapSection, new GroundCover(CELLS, jungle), new Keepout(road, known), 1, 1);
    let bare = 0;
    const bends: number[] = [];
    for (let s = 0; s < road.length; s += 160) for (const d of [-22, 22]) {
      const q = plantAt('scrub', road.offset(s, d).x, road.offset(s, d).z, bySea);
      const mats = q?.groups.icePlant;
      for (let k = 0; k < (mats?.count ?? 0); k++) {
        if (((mats!.own[k]! >>> 8) & 255) < 50) { // hardly any flowers
          bare++;
          continue;
        }
        const [x, , z, size] = mats!.place.subarray(k * 4, k * 4 + 4) as unknown as [number, number, number, number];
        const reach = 0.7 * SPECIES.icePlant.radius * size;
        const height = (dx: number, dz: number) => ground.terrain(q!.x0 + x + dx * reach, q!.z0 + z + dz * reach)?.height ?? NaN;
        // by how much the land under the mat is higher or lower than an even slope
        const bend = height(0, 0) - (height(1, 0) + height(-1, 0) + height(0, 1) + height(0, -1)) / 4;
        if (!Number.isNaN(bend)) bends.push(Math.abs(bend));
      }
    }
    expect(bends.length).toBeGreaterThan(100);
    expect(bare).toBeGreaterThan(100);
    bends.sort((a, b) => a - b);
    expect(bends[Math.floor(0.99 * bends.length)]!, `of ${bends.length} mats in flower, metres`).toBeLessThan(0.06); // twice as much if they bloomed everywhere
  });

  // what comes last, and how far ahead of the car that is done, metres: on Low the bushes, on the others the grass
  it.each([['low', 23.5], ['medium', 35], ['high', 50]] as const)('beside the road stand there from far away on %s: at 60 mph none shoots up in front of the car', (quality, done) => {
    const { plantDensity, plantDistance, terrain } = GRAPHICS[quality];
    const own = new Planter(section, new GroundCover(CELLS, jungle), new Keepout(road, known), plantDensity, terrain.vertexStep);
    const STEP = 26.8 / 60; // one frame, metres
    for (const layer of ['scrub', 'grass', 'trees'] as const) {
      const { square, thinFrom, thinPower, fade, spread, reach: least, reachPerView } = LAYERS[layer];
      const reach = least + reachPerView * plantDistance;
      const { standsAt } = functionsOf(STANDS_GLSL, { uReach: [thinFrom * reach, 1 / ((1 - thinFrom) * reach), thinPower, spread], uFade: fade }) as Record<string, (...numbers: number[]) => number>;
      /** When the turn of each plant comes to thin out: a byte. */
      const turns = new Map<number, string>();
      for (let s = 9000; s < 10200; s += square / 2) for (let d = -14; d <= 14; d += 7) {
        const q = plantAt(layer, road.offset(s, d).x, road.offset(s, d).z, own);
        for (const [name, g] of Object.entries(q?.groups ?? {})) for (let k = 0; k < g.count; k++) {
          const at = road.locate(q!.x0 + g.place[k * 4]!, q!.z0 + g.place[k * 4 + 2]!, 40);
          if (at && Math.abs(at.d) < 14) turns.set(g.tint[k]! >>> 24, `${name} at s ${at.s.toFixed(0)}, d ${at.d.toFixed(1)}`);
        }
      }
      expect(turns.size, layer).toBeGreaterThan(layer === 'trees' ? 3 : 20);
      for (const [turn, plant] of turns) {
        let [begins, ends] = [0, 0];
        for (let away = reach; away > 0 && !ends; away -= STEP) {
          const stands = standsAt!(away, turn / 255);
          if (stands > 0) begins ||= away;
          if (stands > 0.999) ends = away;
        }
        expect(ends, `${plant} is done with growing, metres ahead`).toBeGreaterThan(done);
        expect((begins - ends) / STEP, `${plant}: frames from nothing to its full size`).toBeGreaterThan(15);
      }
    }
  });

  it('are the same on every visit, whatever was planted before', () => {
    const p = road.offset(9000, 25);
    const first = plantAt('scrub', p.x, p.z)!;
    plantAt('trees', p.x + 200, p.z);
    plantAt('scrub', p.x - 64, p.z);
    expect(plantAt('scrub', p.x, p.z)).toEqual(first);
  });
});
