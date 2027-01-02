/** The bed of a rill on the land: wet stones where it runs level, wet rock where it falls, earth along it, and everything else as it was. */
import { describe, expect, it } from 'vitest';
import { gridLayout, type TileAttributes } from '../../src/map/tileMesh';
import { Creek } from '../../src/map/trail/Creeks';
import type { CreekInfo } from '../../src/map/types';
import { bedAt, creekNear, layBeds, nearestOf, type Bed } from '../../src/world/terrain/creekBeds';
import { TileGrid } from '../../src/world/terrain/tileShape';

const CELLS = 64;
const tile = { x0: 128, z0: 192, size: 64 };
const grid = TileGrid.of(CELLS);
const { row, col, vertexCount } = gridLayout(CELLS);
/** Runs to the east through the middle of the tile: level at first, and down a steep slope from x = 160 on. */
const points = Array.from({ length: 61 }, (_, k): CreekInfo['points'][number] => [130 + k, 224, 50 - 0.4 * Math.max(0, k - 30), 2.4, 0.2]);
const rill = new Creek({ id: 'rill', points });
/** Green land. */
const ground = Uint8Array.from({ length: vertexCount * 4 }, (_, k) => [20, 0, 40, 200][k % 4]!);
const attributes = { ground, normal: new Int8Array(vertexCount * 4) } as unknown as TileAttributes;
/** The same as a slope of 58 degrees. */
const steep = { ground, normal: new Int8Array(vertexCount * 4).fill(0.6 * 127) } as unknown as TileAttributes;
const corner = (x: number, z: number): number => (z - tile.z0) * (CELLS + 1) + x - tile.x0;

describe('the bed of a rill', () => {
  const laid = layBeds({ attributes, grid }, tile, [rill], null)!;
  const at = (x: number, z: number) => ({ mark: laid.roadside[corner(x, z)]!, ground: [...laid.ground.subarray(corner(x, z) * 4, corner(x, z) * 4 + 4)] as [number, number, number, number] });

  it('is stones where it runs level and rock where it falls, soaked in both', () => {
    const [level, steep] = [at(140, 224), at(176, 224)];
    for (const { mark, ground } of [level, steep]) {
      expect(mark).toBe(-2);
      expect(ground[3]).toBe(0);
    }
    expect(level.ground[0]).toBe(0);
    expect(level.ground[1]).toBeGreaterThan(200);
    expect(steep.ground[0]).toBeGreaterThan(200);
    expect(steep.ground[1]).toBe(0);
  });

  it('goes over into the land on both sides within a few metres, and not along a straight line', () => {
    const widths: number[] = [];
    for (let x = 135; x < 185; x++) {
      const marks = Array.from({ length: 12 }, (_, k) => at(x, 224 + k).mark);
      for (let k = 1; k < marks.length; k++) expect(marks[k]!).toBeGreaterThanOrEqual(marks[k - 1]! - 0.05);
      widths.push(marks.findIndex((mark) => mark > -0.5));
      expect(marks[5]).toBe(0);
    }
    expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths));
    expect(at(140, 232).ground).toEqual([20, 0, 40, 200]);
    expect(attributes.ground.every((v, k) => v === [20, 0, 40, 200][k % 4])).toBe(true); // physics reads the land from there
  });

  it('is the same on the flaps that hide the borders of the tile', () => {
    for (let v = (CELLS + 1) ** 2; v < vertexCount; v++) expect(laid.roadside[v]).toBe(laid.roadside[row[v]! * (CELLS + 1) + col[v]!]);
  });

  it('leaves the gravel of a road as it is, and tiles without a rill, and a river, which one sees on the photo', () => {
    const gravel = new Uint8Array(vertexCount);
    gravel[corner(140, 224)] = 255;
    const both = layBeds({ attributes, grid }, tile, [rill], gravel)!;
    expect(both.roadside[corner(140, 224)]).toBe(1);
    expect(both.roadside[corner(141, 224)]).toBe(-2);
    expect(layBeds({ attributes, grid }, { ...tile, x0: 1024 }, [rill], null)).toBeNull();
    expect(layBeds({ attributes, grid }, tile, [new Creek({ id: 'river', points: points.map(([x, z, y]) => [x, z, y, 7, 0.5]) })], null)).toBeNull();
  });

  it('has banks of rock where it comes down a cliff', () => {
    const fall = new Creek({ id: 'falls', points: points.map(([x, z], k) => [x, z, 90 - k, 2.4, 0.2]) });
    const falls = layBeds({ attributes: steep, grid }, tile, [fall], null)!;
    for (const z of [224, 226, 228]) expect(falls.ground[corner(160, z) * 4]!).toBeGreaterThan(100);
    expect(falls.roadside[corner(160, 228)]! === 0).toBe(true); // that is the land as the map has it, with more rock
    expect(falls.ground[corner(160, 232) * 4]!).toBe(20);
    expect(layBeds({ attributes, grid }, tile, [fall], null)!.ground[corner(160, 228) * 4]!).toBe(20); // level land beside it is none
  });

  it('is told for a single place as it is laid on the land', () => {
    const near = creekNear([rill], 140, 226, 5);
    for (const z of [224, 225, 226]) {
      const q = nearestOf(near, 140, z)!;
      const bed = bedAt(Math.hypot(q.x - 140, q.z - z) - q.half, q, 0, 140, z, {} as Bed)!;
      expect(-bed.bare - bed.wet).toBeCloseTo(at(140, z).mark, 5);
    }
    expect(creekNear([rill], 140, 240, 5)).toEqual([]);
  });
});
