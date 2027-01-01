import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { onTheDay } from '../../src/conditions/Conditions';
import { decodeHeights, decodeRoad, openPack } from '../../src/map/decode';
import type { Byway } from '../../src/map/Byway';
import { makeByways, type MapSection, type TileData } from '../../src/map/MapSection';
import { RoadPath } from '../../src/map/RoadPath';
import type { Catalog, Features, SectionManifest, TileRef, TrailShape } from '../../src/map/types';
import type { Course } from '../../src/modes/types';

export const MAPS = resolve(__dirname, '../../public/maps');
export const SECTION_DIR = resolve(MAPS, 'big-sur');
export const hasMap = existsSync(resolve(SECTION_DIR, 'section.json'));

export const readBytes = (path: string): Uint8Array => new Uint8Array(readFileSync(path));
export const readBuffer = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
export const manifest = (): SectionManifest => JSON.parse(readFileSync(resolve(SECTION_DIR, 'section.json'), 'utf8')) as SectionManifest;
/** Where Big Sur is on earth, on the day of the drive. */
export const SPOT = onTheDay(manifest().place);
export const features = (): Features => JSON.parse(readFileSync(resolve(SECTION_DIR, 'features.json'), 'utf8')) as Features;
/** The ruts, rocks and ledges of its trails. */
export const trailShapes = (): Record<string, TrailShape> => {
  const { trails } = (JSON.parse(readFileSync(resolve(MAPS, 'index.json'), 'utf8')) as Catalog).sections.find(({ id }) => id === 'big-sur')!;
  return trails ? JSON.parse(readFileSync(resolve(MAPS, trails), 'utf8')) as Record<string, TrailShape> : {};
};
/** The deliveries and lessons there. */
export const COURSE = JSON.parse(readFileSync(resolve(SECTION_DIR, 'course.json'), 'utf8')) as Course;

/**
 * Does something again and again until that has worked, and tells how many times it took. A loop that nothing ends would keep all the other tests waiting for ever, without
 * a word: no time limit can stop it.
 */
export function repeat(step: () => void, worked: () => boolean, most = 1000): number {
  for (let times = 0; times <= most; times++) {
    if (worked()) return times;
    step();
  }
  throw new Error(`Done ${most} times, and it has not worked`);
}

let road: Promise<RoadPath> | null = null;
export function loadRoad(): Promise<RoadPath> {
  return (road ??= (async () => {
    const m = manifest();
    const ch = await decodeRoad(readBytes(resolve(SECTION_DIR, m.road.file)), m.road);
    return new RoadPath(ch, m.road.spacing, m.road.verge);
  })());
}

/** The smaller roads that leave it. */
export async function loadByways(): Promise<Byway[]> {
  const { byways = [] } = manifest();
  return makeByways(byways, await Promise.all(byways.map((b) => decodeRoad(readBytes(resolve(SECTION_DIR, b.road.file)), b.road))), await loadRoad());
}

/** A stand-in for the loaded map with only the finest terrain in it. */
export async function finestTerrain(): Promise<MapSection> {
  const { cells } = manifest().terrain;
  const tiles = new Map<string, TileData>();
  for (const info of manifest().terrain.packs.filter((p) => p.ring === 'near')) {
    const pack = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
    for (const t of pack.tiles) {
      if (t.l !== 0) continue;
      const heights = await decodeHeights(pack, t, cells);
      tiles.set(`0/${t.i}/${t.j}`, { level: 0, i: t.i, j: t.j, x0: t.i * cells, z0: t.j * cells, spacing: 1, heights, attributes: { ground: new Uint8Array((cells + 1) ** 2 * 4) } } as TileData);
    }
  }
  return { manifest: manifest(), tile: (l: number, i: number, j: number) => tiles.get(`${l}/${i}/${j}`) } as unknown as MapSection;
}

/** A stand-in for the loaded map with only the coarsest terrain in it, which covers the whole section. */
export async function coarsestTerrain(): Promise<MapSection> {
  const { cells, levels, packs } = manifest().terrain;
  const refs = new Map<string, TileRef>();
  const tiles = new Map<string, TileData>();
  for (const info of packs.filter((p) => p.ring === 'base')) {
    for (const ref of info.tiles) refs.set(`${ref[0]}/${ref[1]}/${ref[2]}`, ref);
    const pack = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
    for (const t of pack.tiles) if (t.l === levels - 1) tiles.set(`${t.l}/${t.i}/${t.j}`, { heights: await decodeHeights(pack, t, cells) } as TileData);
  }
  return { manifest: manifest(), refs, tile: (l: number, i: number, j: number) => tiles.get(`${l}/${i}/${j}`) } as unknown as MapSection;
}
