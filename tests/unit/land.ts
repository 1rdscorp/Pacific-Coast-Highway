/** The land of the real map with everything that its tiles know, for tests that ask what lies or stands on it. Reads only the packs that are asked for. */
import { resolve } from 'node:path';
import { decodeHeights, decodeMaterials, openPack, type PackFile, type TileBlock } from '../../src/map/decode';
import { tileKey, type MapSection, type TileData } from '../../src/map/MapSection';
import { Emitter } from '../../src/core/events';
import type { Storey } from '../../src/map/openness';
import { buildTileAttributes, sampleTile } from '../../src/map/tileMesh';
import { Creek } from '../../src/map/trail/Creeks';
import { layNets } from '../../src/map/trail/layNets';
import { features, loadByways, loadRoad, manifest, readBuffer, SECTION_DIR, trailShapes } from './helpers';

export const CELLS = 128;

export class Land {
  private readonly blocks = new Map<string, { t: TileBlock; pack: PackFile }>();
  private readonly heights = new Map<string, Float32Array>();
  private readonly tiles = new Map<string, TileData>();

  static async open(): Promise<Land> {
    const land = new Land();
    for (const { file } of manifest().terrain.packs) {
      const pack = openPack(readBuffer(resolve(SECTION_DIR, file)));
      for (const t of pack.tiles) land.blocks.set(tileKey(t.l, t.i, t.j), { t, pack });
    }
    return land;
  }

  keys(level: number): [i: number, j: number][] {
    return [...this.blocks.values()].filter(({ t }) => t.l === level).map(({ t }) => [t.i, t.j]);
  }

  has(level: number, i: number, j: number): boolean {
    return this.blocks.has(tileKey(level, i, j));
  }

  private async heightsOf(level: number, i: number, j: number): Promise<Float32Array> {
    const key = tileKey(level, i, j);
    if (!this.heights.has(key)) {
      const { t, pack } = this.blocks.get(key)!;
      this.heights.set(key, await decodeHeights(pack, t, CELLS));
    }
    return this.heights.get(key)!;
  }

  /** One tile as the worker makes it, with all the tiles above it. */
  async tile(level: number, i: number, j: number): Promise<TileData> {
    const key = tileKey(level, i, j);
    const known = this.tiles.get(key);
    if (known) return known;
    const { t, pack } = this.blocks.get(key)!;
    const storeys: Storey[] = [];
    for (let up = 0; this.has(level + up, i >> up, j >> up); up++) storeys.push({ heights: await this.heightsOf(level + up, i >> up, j >> up), level: level + up, i: i >> up, j: j >> up });
    const parent = storeys[1] ? { heights: storeys[1].heights, spacing: 2 << level, east: (i & 1) as 0 | 1, south: (j & 1) as 0 | 1 } : null;
    const attributes = buildTileAttributes(CELLS, 1 << level, storeys[0]!.heights, await decodeMaterials(pack, t, CELLS), t.base, t.step, parent, storeys);
    const size = CELLS << level;
    const made: TileData = {
      key, level, i, j, x0: i * size, z0: j * size, size, spacing: 1 << level, min: attributes.min, max: attributes.max, heights: storeys[0]!.heights, attributes, photo: null,
    };
    this.tiles.set(key, made);
    return made;
  }

  /** Height of the bare ground on the finest tile that has been asked for. */
  heightAt(x: number, z: number): number {
    for (let l = 0; l < 7; l++) {
      const t = this.tiles.get(tileKey(l, Math.floor(x / (CELLS << l)), Math.floor(z / (CELLS << l))));
      if (t) return sampleTile(CELLS, t.spacing, t.heights, (x - t.x0) / t.spacing, (z - t.z0) / t.spacing).height;
    }
    throw new Error(`No land has been asked for at ${x}, ${z}`);
  }

  /** Stands in for the loaded map: it knows the tiles that have been asked for so far. */
  async section(): Promise<MapSection> {
    const [road, byways] = [await loadRoad(), await loadByways()];
    const finestTile = (x: number, z: number) => {
      for (let l = 0; l < 7; l++) {
        const t = this.tiles.get(tileKey(l, Math.floor(x / (CELLS << l)), Math.floor(z / (CELLS << l))));
        if (t) return t;
      }
      return undefined;
    };
    const known = features();
    const section = {
      manifest: manifest(), features: known, road, byways, finestTile, tile: (l: number, i: number, j: number) => this.tiles.get(tileKey(l, i, j)),
      trails: trailShapes(), creeks: (known.creeks ?? []).map((info) => new Creek(info)), events: new Emitter(),
    } as unknown as MapSection;
    layNets(section);
    return section;
  }
}
