/** Hills that stand between the road and the low sun, from the map's own coarse heights. */
import { describe, expect, it } from 'vitest';
import { seen, sunAt, sunTimes } from '../../src/conditions/sunPath';
import { Hills } from '../../src/world/atmosphere/Hills';
import { coarsestTerrain, hasMap, loadRoad, SPOT } from './helpers';

/** A wall that runs from north to south, so high and so far east of x = 0. */
const wall = (height: number, east: number): Hills => {
  const [columns, rows, step] = [201, 201, 64];
  const heights = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) if (Math.abs(c * step - 6400 - east) < 100) heights[r * columns + c] = height;
  return new Hills(-6400, -6400, step, columns, rows, heights);
};
const towards = (degreesUp: number, east = 1) => {
  const a = (degreesUp * Math.PI) / 180;
  return { x: Math.cos(a) * east, y: Math.sin(a), z: 0 };
};

describe('the shade of far hills', () => {
  it('ends where the line to the sun clears them, with a soft edge', () => {
    const hills = wall(300, 3000); // that is 5.7 degrees high from sea level
    expect(hills.reaches(0, 0, 0, towards(4))).toBe(0);
    expect(hills.reaches(0, 0, 0, towards(7))).toBe(1);
    expect(hills.reaches(0, 0, 0, towards(4, -1)), 'the sun on the other side').toBe(1);
    // 100 m up it is only 3.8 degrees
    expect(hills.reaches(0, 100, 0, towards(4.4))).toBe(1);
    let before = 0;
    for (let degrees = 4; degrees <= 7; degrees += 0.05) {
      const now = hills.reaches(0, 0, 0, towards(degrees));
      expect(now).toBeGreaterThanOrEqual(before);
      expect(now - before).toBeLessThan(0.35);
      before = now;
    }
  });

  it('level land and the sea never shade anything, not even from a sun on the horizon', () => {
    const hills = new Hills(0, 0, 1, 2, 2, new Float32Array(4));
    for (const degrees of [0, 0.2, 5, 90]) expect(hills.reaches(0, 2, 0, towards(degrees)), `${degrees}`).toBeGreaterThan(0.5);
  });

  it('knows the heights of the land', () => {
    const hills = wall(300, 3000);
    expect(hills.height(3008, 10)).toBeGreaterThan(250);
    expect(hills.height(0, 0)).toBe(0);
    expect(hills.height(1e6, -1e6), 'beyond the edge').toBe(0);
    const { x, y, z, w } = hills.frame();
    expect((hills.x0 + x) * z).toBeCloseTo(0.5 / hills.columns, 9); // the middle of the first pixel
    expect((hills.z0 + y) * w).toBeCloseTo(0.5 / hills.rows, 9);
  });
});

describe.skipIf(!hasMap)('the road on June 4', () => {
  it('lies in the shade until about a quarter to eight, and in the evening it has the sun until it sets', async () => {
    const hills = Hills.of(await coarsestTerrain());
    const road = await loadRoad();
    const { rise, set } = sunTimes(SPOT);
    const [first, last]: [number[], number[]] = [[], []];
    for (let s = 0; s < road.length; s += 500) {
      const { x, y, z } = road.at(s);
      const lit = (hours: number) => hills.reaches(x, y + 1.2, z, seen(sunAt(SPOT, hours))) > 0.5;
      let hours = rise;
      while (!lit(hours) && hours < 12) hours += 1 / 60;
      first.push(hours);
      hours = set;
      while (!lit(hours) && hours > 15) hours -= 1 / 60;
      last.push(hours);
    }
    const share = (list: number[], part: number) => [...list].sort((a, b) => a - b)[Math.floor(part * (list.length - 1))]!;
    // worked out from finer heights by another program: 6:36, 7:16, 7:44 and 8:20. These here leave out what is nearer than 160 m, so the sun comes a little earlier
    for (const [part, hours] of [[0, 6.6], [0.25, 7.27], [0.5, 7.73], [0.75, 8.33]] as const) expect(Math.abs(share(first, part) - hours), `${part}: ${share(first, part)}`).toBeLessThan(0.42);
    expect(share(last, 0.5)).toBeGreaterThan(20.2);
  });
});
