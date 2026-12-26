import { resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeHeights, decodeMaterials, decodeShore, openPack, shoreMetres } from '../../src/map/decode';
import { decodeSurf, guessSurf, type SurfMap } from '../../src/map/surf';
import { sampleTile } from '../../src/map/tileMesh';
import { loadRoad, manifest, readBuffer, readBytes, SECTION_DIR } from './helpers';

const CELLS = 128;
const m = manifest();

/** Rocks that OpenStreetMap knows and the elevation model of the USGS lacks: where they are, and their height in the laser survey. */
const ROCKS = [
  { name: 'off s 4214', x: -1780, z: -7430, top: 6.1 },
  { name: 'off s 4930', x: -1460, z: -6772, top: 6.6 },
  { name: 'off s 8868', x: -663, z: -3070, top: 8.8 },
  { name: 'off s 11018', x: 194, z: -1327, top: 27.9 },
  { name: 'before Bixby', x: 32, z: 155, top: 25.9 },
  { name: 'Lobos Rock', x: -2785, z: -8634, top: 8.5 },
  { name: 'reef off s 20974', x: 1126, z: 6759, top: 3.8 },
];

interface Tile { l: number; i: number; j: number; heights: Float32Array; ground: Uint8Array }

async function tilesAt(points: { x: number; z: number }[], levels: number[]): Promise<Tile[]> {
  const wanted = new Set(points.flatMap((p) => levels.map((l) => `${l}/${Math.floor(p.x / (CELLS << l))}/${Math.floor(p.z / (CELLS << l))}`)));
  const out: Tile[] = [];
  for (const info of m.terrain.packs) {
    if (!info.tiles.some((t) => wanted.has(`${t[0]}/${t[1]}/${t[2]}`))) continue;
    const pack = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
    for (const t of pack.tiles) {
      if (wanted.has(`${t.l}/${t.i}/${t.j}`)) out.push({ l: t.l, i: t.i, j: t.j, heights: await decodeHeights(pack, t, CELLS), ground: await decodeMaterials(pack, t, CELLS) });
    }
  }
  return out.sort((a, b) => a.l - b.l);
}

const covers = (t: Tile, x: number, z: number): boolean => Math.floor(x / (CELLS << t.l)) === t.i && Math.floor(z / (CELLS << t.l)) === t.j;

describe('rocks in the sea', () => {
  let tiles: Tile[] = [];
  beforeAll(async () => {
    tiles = await tilesAt(ROCKS.flatMap((r) => [-40, 0, 40].flatMap((dx) => [-40, 0, 40].map((dz) => ({ x: r.x + dx, z: r.z + dz })))), [0, 1, 2]);
  });

  it('stand where the survey has measured them, as high as it says, in tiles fine enough for their shape', () => {
    for (const r of ROCKS) {
      const t = tiles.find((q) => covers(q, r.x, r.z))!;
      expect(t.l, r.name).toBeLessThanOrEqual(r.name === 'Lobos Rock' ? 2 : 1); // a kilometre out, 4 m between heights must do
      let top = -Infinity;
      for (let dx = -40; dx <= 40; dx += 2) {
        for (let dz = -40; dz <= 40; dz += 2) {
          const here = tiles.find((q) => q.l === t.l && covers(q, r.x + dx, r.z + dz));
          if (!here) continue;
          const g = 1 << here.l;
          top = Math.max(top, sampleTile(CELLS, g, here.heights, (r.x + dx - here.i * CELLS * g) / g, (r.z + dz - here.j * CELLS * g) / g).height);
        }
      }
      expect(top, r.name).toBeGreaterThan(r.top * 0.8);
      expect(top, r.name).toBeLessThan(r.top + 1.5);
    }
  });

  it('are bare rock, and not sand or grass', () => {
    const n = CELLS + 1;
    for (const r of ROCKS) {
      const t = tiles.find((q) => covers(q, r.x, r.z))!;
      const g = 1 << t.l;
      const k = Math.round((r.z - t.j * CELLS * g) / g) * n + Math.round((r.x - t.i * CELLS * g) / g);
      const [rock, sand, earth, green] = [0, 1, 2, 3].map((p) => t.ground[p * n * n + k]!) as [number, number, number, number];
      expect(rock, r.name).toBe(15);
      expect(sand + earth + green, r.name).toBe(0);
    }
  });

  it('leave the shore of the mainland as it is: the sea floor and the rows of waves go by that', async () => {
    const { shore } = m;
    const bytes = await decodeShore(readBytes(resolve(SECTION_DIR, shore.file)), shore);
    for (const r of ROCKS) {
      const at = Math.round((r.z - shore.z0) / shore.step) * shore.w + Math.round((r.x - shore.x0) / shore.step);
      expect(shoreMetres(bytes[at]!), r.name).toBeGreaterThan(7);
    }
  });
});

describe('map of the surf', () => {
  let map: SurfMap;
  beforeAll(async () => {
    map = await decodeSurf(readBytes(resolve(SECTION_DIR, m.surf!.file)), m.surf!);
  });
  const at = (x: number, z: number) => {
    const k = (Math.round((z - map.z0) / map.step) * map.w + Math.round((x - map.x0) / map.step)) * 4;
    return { line: (map.bytes[k]! - 128) / 4, breaks: map.bytes[k + 1]! / 255, milky: map.bytes[k + 2]! / 255, open: map.bytes[k + 3]! / 255 };
  };
  /** The largest value within some metres. */
  const most = (x: number, z: number, reach: number, what: 'breaks' | 'milky') => {
    let best = 0;
    for (let dx = -reach; dx <= reach; dx += 4) for (let dz = -reach; dz <= reach; dz += 4) best = Math.max(best, at(x + dx, z + dz)[what]);
    return best;
  };

  it('has its water line where the ground goes under, round the rocks as well', async () => {
    for (const r of ROCKS) expect(at(r.x, r.z).line, r.name).toBeLessThan(-1);
    const places: { x: number; z: number }[] = [];
    for (let k = 0; k < map.w * map.h; k += 61) {
      const line = (map.bytes[k * 4]! - 128) / 4;
      if (Math.abs(line) > 5 && Math.abs(line) < 25) places.push({ x: map.x0 + (k % map.w) * map.step, z: map.z0 + Math.floor(k / map.w) * map.step });
    }
    const tiles = await tilesAt(places, [1]);
    let checked = 0;
    let wrong = 0;
    for (const p of places) {
      const t = tiles.find((q) => covers(q, p.x, p.z));
      if (!t) continue;
      const height = sampleTile(CELLS, 2, t.heights, (p.x - t.i * 256) / 2, (p.z - t.j * 256) / 2).height;
      checked++;
      if (at(p.x, p.z).line > 0 ? height > 0.2 : height < -0.2) wrong++;
    }
    expect(checked).toBeGreaterThan(1000);
    expect(wrong / checked).toBeLessThan(0.01);
  });

  it('has white water round the rocks and along the beaches, and calm water out at sea and in the lee', async () => {
    for (const r of ROCKS) expect(most(r.x - 25, r.z - 10, 36, 'breaks'), r.name).toBeGreaterThan(0.45);
    expect(at(1060, 6700).breaks, 'the long beach north of Point Sur').toBeGreaterThan(0.6);
    expect(most(2300, 8700, 60, 'breaks'), 'the bay south of Point Sur').toBeLessThan(0.35);
    const road = await loadRoad();
    let calm = 0;
    let seen = 0;
    for (let s = 0; s < road.length; s += 100) {
      const p = road.at(s);
      for (let x = p.x - 200; x > map.x0; x -= 40) {
        const q = at(x, p.z);
        if (q.line < 31) continue;
        seen++;
        if (q.breaks < 0.1) calm++;
      }
    }
    expect(seen).toBeGreaterThan(3000);
    expect(calm / seen).toBeGreaterThan(0.93);
  });

  it('knows the lee of a rock from its weather side', () => {
    const rock = ROCKS[4]!;
    expect(at(rock.x - 110, rock.z - 40).open).toBeGreaterThan(0.9); // the swell comes from the west-north-west
    expect(at(rock.x + 40, rock.z + 25).open).toBeLessThan(0.6);
  });

  it('comes in a quarter of the size as well', async () => {
    const small = await decodeSurf(readBytes(resolve(SECTION_DIR, m.surf!.file)), m.surf!, 2);
    expect([small.w, small.h, small.step]).toEqual([map.w / 2, map.h / 2, map.step * 2]);
    for (let k = 0; k < small.w * small.h; k += 1013) {
      const [c, r] = [k % small.w, Math.floor(k / small.w)];
      for (let b = 0; b < 4; b++) expect(small.bytes[k * 4 + b]).toBe(map.bytes[(r * 2 * map.w + c * 2) * 4 + b]);
    }
  });

  it('is read back as it was written', async () => {
    const [w, h] = [4, 4];
    const planes = [Array.from({ length: 16 }, (_, k) => (k * 37) % 255), Array.from({ length: 16 }, (_, k) => (k * 91) % 256), [0, 100, 200, 60], [255, 5, 15, 25]];
    const down = planes.flatMap((p) => {
      const width = p.length === 16 ? w : w / 2;
      return p.map((v, k) => (v - (k >= width ? p[k - width]! : 0) + 256) % 256);
    });
    const read = await decodeSurf(new Uint8Array(deflateRawSync(new Uint8Array(down))), { file: '', x0: 8, z0: 16, step: 4, w, h });
    expect(read).toMatchObject({ x0: 8, z0: 16, step: 4, w, h });
    const plane = (b: number) => Array.from({ length: 16 }, (_, k) => read.bytes[k * 4 + b]);
    expect(plane(0)).toEqual(planes[0]);
    expect(plane(1)).toEqual(planes[1]);
    expect(plane(2)).toEqual([0, 50, 100, 100, 100, 90, 80, 80, 200, 130, 60, 60, 200, 130, 60, 60]); // halfway between its neighbours
    await expect(decodeSurf(new Uint8Array(deflateRawSync(new Uint8Array(7))), { file: '', x0: 0, z0: 0, step: 4, w, h })).rejects.toThrow('wrong size');
  });

  it('is guessed from the shore map where a section has none', () => {
    const shore = new Uint8Array([0, 80, 90, 100, 130, 255]); // from far inland to far out at sea
    const { bytes } = guessSurf(shore, { file: '', x0: 0, z0: 0, step: 8, w: 6, h: 1 });
    const line = [0, 1, 2, 3, 4, 5].map((k) => (bytes[k * 4]! - 128) / 4);
    expect(line).toEqual([-32, -4, 0, 4, 31.5, 31.5]);
    const breaks = [0, 1, 2, 3, 4, 5].map((k) => bytes[k * 4 + 1]!);
    expect(breaks[2]).toBeGreaterThan(150);
    expect(breaks[4]).toBe(0);
    expect(breaks[5]).toBe(0);
  });
});
