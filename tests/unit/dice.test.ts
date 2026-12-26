/** Random numbers for whole numbers: the same every time, evenly spread, and none of them gives away what its neighbours are. */
import { describe, expect, it } from 'vitest';
import { dice, DICE_GLSL } from '../../src/core/dice';

/** How far two lists go up and down together: 0 for not at all, 1 for always. */
function together(a: readonly number[], b: readonly number[]): number {
  const mean = (list: readonly number[]) => list.reduce((x, y) => x + y, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  const spread = (list: readonly number[], m: number) => Math.sqrt(mean(list.map((v) => (v - m) ** 2)));
  return Math.abs(mean(a.map((v, k) => (v - ma) * (b[k]! - mb)))) / (spread(a, ma) * spread(b, mb));
}
function expectEven(list: readonly number[], what: string): void {
  const tenths = Array<number>(10).fill(0);
  for (const v of list) tenths[Math.floor(v * 10)]!++; // fails with a number below 0 or from 1 on
  for (const count of tenths) expect(Math.abs((10 * count) / list.length - 1), what).toBeLessThan(0.12);
}

const SIDE = 100;
const grid = (f: (i: number, j: number) => number): number[] => Array.from({ length: SIDE * SIDE }, (_, k) => f((k % SIDE) - 50, Math.floor(k / SIDE) - 50));

describe('for scripts', () => {
  it('they are always the same, or every plant and every rock would move', () => {
    expect(dice(3, -7, 11)).toBeCloseTo(0.902222979, 8);
    expect(dice(0)).toBeCloseTo(0.340194320, 8);
    expect(new Set(grid((i, j) => dice(i, j))).size).toBeGreaterThan(0.999 * SIDE * SIDE);
  });

  it('they are evenly spread over land north, south, east and west, whatever the third number', () => {
    for (const k of [0, 1, 4711, -5]) expectEven(grid((i, j) => dice(i, j, k)), `${k}`);
  });

  it('neighbours have nothing to do with each other', () => {
    const here = grid((i, j) => dice(i, j, 2));
    const others = { east: grid((i, j) => dice(i + 1, j, 2)), south: grid((i, j) => dice(i, j + 1, 2)), next: grid((i, j) => dice(i, j, 3)), turned: grid((i, j) => dice(j, i, 2)) };
    for (const [name, list] of Object.entries(others)) expect(together(here, list), name).toBeLessThan(0.04);
  });
});

describe('for shaders', () => {
  // what the graphics card does with one number, by the numbers that stand in the shader
  const [first, second] = [...DICE_GLSL.matchAll(/\) \* (0x\w+)u;/g)].slice(0, 2).map((m) => Number(m[1]));
  const factors = DICE_GLSL.match(/uint\(n\) \* uvec4\(([^)]*)\)/)![1]!.split(', ').map((f) => Number(f.slice(0, -1)));
  const four = (n: number): number[] => factors.map((factor, k) => {
    let h = Math.imul(n, factor) + k + 1;
    h = Math.imul(h ^ (h >>> 16), first!);
    h = Math.imul(h ^ (h >>> 13), second!);
    return ((h ^ (h >>> 16)) >>> 8) / 16777216;
  });
  const all = Array.from({ length: SIDE * SIDE }, (_, n) => four(n - 500));

  it('all four numbers are evenly spread, and none has to do with another or with the next', () => {
    expect(factors).toHaveLength(4);
    for (const factor of factors) expect(factor % 2).toBe(1);
    const lists = factors.map((_, k) => all.map((v) => v[k]!));
    lists.forEach((list, k) => {
      expectEven(list, `number ${k}`);
      expect(together(list.slice(1), list.slice(0, -1)), `${k} and the next`).toBeLessThan(0.04);
      for (let q = 0; q < k; q++) expect(together(list, lists[q]!), `${q} and ${k}`).toBeLessThan(0.04);
    });
  });
});
