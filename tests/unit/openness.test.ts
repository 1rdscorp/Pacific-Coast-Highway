import { beforeAll, describe, expect, it } from 'vitest';
import { AROUND, lookAround } from '../../src/map/openness';
import { CELLS, Land } from './land';

const W = CELLS + 3;
/** Looks around on a made-up tile whose heights are given by a function of metres from its corner. */
const look = (height: (x: number, z: number) => number) => {
  const heights = Float32Array.from({ length: W * W }, (_, k) => height((k % W) - 1, Math.floor(k / W) - 1));
  const wide = Float32Array.from({ length: W * W }, (_, k) => height(((k % W) - 1) * 2, (Math.floor(k / W) - 1) * 2));
  const seen = lookAround(CELLS, [{ heights, level: 0, i: 0, j: 0 }, { heights: wide, level: 1, i: 0, j: 0 }], { row: 0, column: 0, count: CELLS + 1 });
  return (x: number, z: number) => {
    const o = z * (CELLS + 1) + x;
    return { open: seen.open[o]!, bulge: seen.bulge[o]!, skyline: seen.skyline.map((high) => high[o]!) };
  };
};

describe('how open a place lies', () => {
  it('level land and even slopes see all of their sky', () => {
    const plain = look(() => 20)(40, 50);
    expect(plain.open).toBeCloseTo(1, 5);
    expect(plain.bulge).toBeCloseTo(0, 5);
    expect(Math.max(...plain.skyline)).toBe(0);
    const slope = look((x) => 20 + x * 1.5)(40, 50);
    expect(slope.open).toBeCloseTo(1, 4);
    expect(slope.bulge).toBeCloseTo(0, 4);
    expect(slope.skyline[0]).toBeCloseTo(Math.sin(Math.atan(1.5)), 4); // the land climbs to the east
    expect(slope.skyline[4]).toBe(0);
  });

  it('the foot of a wall and the bottom of a gully lose sky, a ridge does not', () => {
    const wall = look((x) => (x > 60 ? 30 : 10));
    expect(wall(59, 64).open).toBeLessThan(0.75);
    expect(wall(20, 64).open).toBeGreaterThan(0.97);
    expect(wall(59, 64).skyline[0]).toBeGreaterThan(0.97);
    expect(wall(59, 64).skyline[4]).toBe(0);
    const fold = (x: number) => 50 + Math.abs(x - 64);
    expect(look(fold)(64, 64).open).toBeLessThan(0.6);
    expect(look(fold)(64, 64).bulge).toBeLessThan(-0.8);
    const ridge = look((x) => 90 - Math.abs(x - 64))(64, 64);
    expect(ridge.open).toBeCloseTo(1, 5);
    expect(ridge.bulge).toBeGreaterThan(0.8);
  });

  it('the sea is level, however deep it is', () => {
    const shore = look((x) => (x > 64 ? 1 : -40));
    expect(shore(66, 64).open).toBeCloseTo(1, 5);
    expect(shore(60, 64).skyline[0]).toBeLessThan(0.3);
  });
});

describe('on the real map', () => {
  let land: Land;
  beforeAll(async () => { land = await Land.open(); });
  const vertex = (r: number, c: number) => r * (CELLS + 1) + c;

  it('neighbouring tiles say the same about the places they share', async () => {
    let checked = 0;
    let off = 0;
    for (const level of [0, 1, 2, 3]) {
      const list = land.keys(level).filter(([i, j]) => land.has(level, i + 1, j) && land.has(level, i, j + 1));
      for (const [i, j] of list.filter((_, k) => k % Math.ceil(list.length / 8) === 0)) {
        const [own, east, south] = [await land.tile(level, i, j), await land.tile(level, i + 1, j), await land.tile(level, i, j + 1)];
        for (let k = 0; k <= CELLS; k++) {
          for (const [other, a, b] of [[east, vertex(k, CELLS), vertex(k, 0)], [south, vertex(CELLS, k), vertex(0, k)]] as const) {
            for (const [name, size] of [['sky', 4], ['skyline', AROUND]] as const) {
              for (let m = 0; m < size; m++) {
                const gap = Math.abs(own.attributes[name][a * size + m]! - other.attributes[name][b * size + m]!);
                // beside a corner where the next tile is missing, a few heights come from the coarser level
                expect(gap, `${name} ${m} of ${own.key} and ${other.key} at ${k}`).toBeLessThan(40);
                if (gap > 1) off++;
                checked++;
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50000);
    expect(off / checked).toBeLessThan(0.002);
  });

  it('a tile that has moved on to the coarser level looks like its parent', async () => {
    const [i, j] = land.keys(0)[100]!;
    const [own, parent] = [await land.tile(0, i, j), await land.tile(1, i >> 1, j >> 1)];
    let darkest = 255;
    for (let r = 0; r <= CELLS; r += 2) {
      for (let c = 0; c <= CELLS; c += 2) {
        const above = vertex((j & 1) * 64 + r / 2, (i & 1) * 64 + c / 2) * 4;
        const at = vertex(r, c) * 4;
        expect(Math.abs(own.attributes.sky[at + 1]! - parent.attributes.sky[above]!)).toBeLessThanOrEqual(1);
        expect(Math.abs(own.attributes.sky[at + 3]! - parent.attributes.sky[above + 2]!)).toBeLessThanOrEqual(1);
        darkest = Math.min(darkest, own.attributes.sky[at]!);
      }
    }
    expect(darkest).toBeLessThan(240); // it is not all sky
  });
});
