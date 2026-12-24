import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeHeights, decodeMaterials, openPack } from '../../src/map/decode';
import { Ground } from '../../src/map/Ground';
import type { MapSection, TileData } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { buildTileAttributes } from '../../src/map/tileMesh';
import { GroundCover, type PhotoReader, type Spot } from '../../src/world/plants/GroundCover';
import { Keepout } from '../../src/world/plants/Keepout';
import { GIRTH, Planter, type PlantSquare } from '../../src/world/plants/Planter';
import { GROWING, LAYERS, SPECIES, type LayerName, type SpeciesName } from '../../src/world/plants/species';
import { features, loadRoad, manifest, readBuffer, SECTION_DIR } from './helpers';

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
  let planter: Planter;
  let ground: Ground;
  const known = features();
  const squares: PlantSquare[] = [];
  const all: Standing[] = [];

  const plantAt = (layer: LayerName, x: number, z: number): PlantSquare | null => {
    const n = LAYERS[layer].square;
    const x0 = Math.floor(x / n) * n;
    const z0 = Math.floor(z / n) * n;
    const tile = tiles.get(`${Math.floor(x0 / CELLS)}/${Math.floor(z0 / CELLS)}`);
    return tile ? planter.plant(layer, x0, z0, tile) : null;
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
    const section = { manifest: m, road, shoreDistance: () => -300, finestTile: (x: number, z: number) => tiles.get(`${Math.floor(x / CELLS)}/${Math.floor(z / CELLS)}`) } as unknown as MapSection;
    ground = new Ground(section);
    planter = new Planter(section, new GroundCover(CELLS, jungle), new Keepout(road, known), 1, 1);
    // every square the road touches, plus the ones beside it
    const done = new Set<string>();
    for (const layer of ['scrub', 'grass', 'trees'] as const) {
      const n = LAYERS[layer].square;
      for (let s = 0; s <= road.length; s += layer === 'grass' ? 40 : 12) for (const d of [-24, -9, 0, 9, 24]) {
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
  }, 120000);

  it('cover the land beside the whole road', () => {
    expect(squares.length).toBeGreaterThan(2000);
    expect(all.length).toBeGreaterThan(200000);
    for (const name of ['coyoteBrush', 'coffeeberry', 'grass', 'cypress'] as const) expect(all.some((p) => p.name === name), name).toBe(true);
  });

  it('never stand on the road, a shoulder, a pullout or a bridge, nor reach over them', () => {
    let nearest = Infinity;
    for (const p of all) {
      const at = road.locate(p.x, p.z, 40);
      if (!at || at.s <= 0 || at.s >= road.length) continue; // past the ends there is no road
      if (road.isBridge(at.s)) {
        if (Math.abs(at.d) - p.radius < 5) throw new Error(`${p.name} on the bridge at ${at.s.toFixed(0)}`);
        continue;
      }
      const gap = Math.abs(at.d) - road.edge(at.s, at.d);
      nearest = Math.min(nearest, gap);
      const creeps = p.name === 'grass' || p.name === 'bunchgrass';
      if (gap < (creeps ? 0 : p.radius)) throw new Error(`${p.name} at s ${at.s.toFixed(1)}, d ${at.d.toFixed(2)} is only ${gap.toFixed(2)} m from the gravel, radius ${p.radius.toFixed(2)}`);
    }
    expect(nearest).toBeLessThan(0.4); // and grass does creep right up to the edge
  });

  it('leave guardrails clear', () => {
    for (const p of all) {
      const at = road.locate(p.x, p.z, 12);
      if (!at || road.isBridge(at.s)) continue;
      const gap = Math.abs(at.d) - road.edge(at.s, at.d);
      if (gap > GROWING.railGap - 0.05) continue;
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
  }, 120000);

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

  it('are the same on every visit, whatever was planted before', () => {
    const p = road.offset(9000, 25);
    const first = plantAt('scrub', p.x, p.z)!;
    plantAt('trees', p.x + 200, p.z);
    plantAt('scrub', p.x - 64, p.z);
    expect(plantAt('scrub', p.x, p.z)).toEqual(first);
  });
});
