/** Headlights and other lamps in fog: the real text of the shader against sums with many more looks and the numbers of the research for this stage. */
import { describe, expect, it } from 'vitest';
import { towards } from '../../src/world/light/beam';
import { FOG_LIGHT_GLSL, LUMENS } from '../../src/world/light/fogLight';
import { functionsOf, type Value } from './runShader';

const RAD = Math.PI / 180;
/** The beam comes from its formula here, and not from the picture that the graphics card has of it. Light that goes astray more than once is looked at on its own. */
const TEXT = FOG_LIGHT_GLSL.replace('float headlight(', 'float fromPicture(');
const LOOKS = Number(/LOOKS = (\d+);/.exec(TEXT)![1]);
const headlight = (slope: Value, high: Value) => { const [right, up] = slope as [number, number]; return towards(right, up, 1, high as number); };
const { strayGlow, fogHalo } = functionsOf(TEXT) as Record<string, (...args: (number | readonly number[])[]) => number>;
/**
 * Candela per square metre that come back from fog along a line of sight, of light that has gone astray once. Eye and direction in the axes of the lamps: metres to the right, up
 * and ahead of the middle between them. `half` is half the distance between the two.
 */
function ownFog(eye: readonly number[], way: readonly number[], far: number, loss: number, half: number, high: number, looks = LOOKS): number {
  const inScene = ([right, up, ahead]: readonly number[]) => [-right!, up!, ahead!];
  const lampValues = [[0, 0, 0, 1], [-1, 0, 0, half], [0, 0, 1, high], [1, 1, 1, 600]];
  const once = functionsOf(TEXT.replace('float strayGlow(', 'float ownStrayGlow('), { headlight, strayGlow: () => 0, LOOKS: looks, lampValues, lampCounts: [1, 0, 0, 1] });
  return (once.ownFog!(inScene(eye), inScene(way), far, loss) as number[])[1]!;
}
/**
 * From the middle between the lamps to the eyes of the driver, metres to the right, up and ahead, half the distance between the lamps, and their height above the
 * road. And other places from which one looks at the light, with the way that the picture faces from there: over the hood, from behind, from all around the
 * vehicle, and a metre in front of the lamps.
 */
const CAR = {
  eye: [-0.37, 0.46, -2.1], half: 0.65, up: 0.7,
  views: {
    hood: [[0, 0.57, -0.97], [0, -0.05, 1]], behind: [[0, 2.05, -8.8], [0, -0.15, 1]], 'before the corner': [[-3.8, 0.8, 3.1], [0.6, -0.12, -0.8]], beside: [[-6.4, 1.1, -1], [1, -0.17, 0]],
    'behind the corner': [[-3.1, 1.7, -7.5], [0.5, -0.26, 0.84]], 'in the light': [[0.65, 0.05, 1], [0, 0, 1]], 'in front of it': [[0, 0.3, 1], [0, -0.3, -1]], 'on the road ahead': [[3.5, 1, 18], [-0.2, -0.06, -1]],
  },
};
const TRUCK = {
  eye: [-0.6, 1.48, -2.2], half: 0.92, up: 0.97,
  views: {
    hood: [[0, 1.31, -1.19], [0, -0.095, 1]], behind: [[0, 4.8, -16.3], [0, -0.18, 1]], 'before the corner': [[-7.6, 2.2, 6.9], [0.58, -0.12, -0.8]], beside: [[-12.6, 2.9, -1.3], [1, -0.17, 0.17]],
    'in the light': [[0.92, 0.05, 1], [0, 0, 1]], 'in front of it': [[0, 0.3, 1], [0, -0.3, -1]],
  },
};
/** Candela per square metre looking so many degrees down, in fog in which one sees so far, with low or high beams. */
const wall = ({ eye, half }: Pick<typeof CAR, 'eye' | 'half'>, down: number, sight: number, high: number) => (
  ownFog(eye, [0, -Math.sin(down * RAD), Math.cos(down * RAD)], 60, 3 / sight, half, high));

describe('one\'s own headlights in fog', () => {
  it('a few looks at the beam give the same as a hundred, from everywhere: no line of sight falls out of line with its neighbors', () => {
    const [across, down] = [[-28, -10, 0, 5, 18], [-13, -4, -1, 0.5, 2, 3.5, 5, 6.5, 8.5, 12]];
    for (const { eye, half, up, views } of [CAR, TRUCK]) for (const [name, [at, ahead]] of Object.entries({ seat: [eye, [0, -0.05, 1]], ...views })) {
      const [x, y, z] = ahead as [number, number, number];
      const off: number[] = [];
      for (const loss of [0.03, 0.001]) for (const high of [0, 1]) for (const h of across) for (const v of down) {
        const [turn, tip] = [Math.atan2(x, z) + h * RAD, Math.atan2(y, Math.hypot(x, z)) - v * RAD];
        const way = [Math.sin(turn) * Math.cos(tip), Math.sin(tip), Math.cos(turn) * Math.cos(tip)];
        const far = way[1]! < 0 ? (at![1]! + up) / -way[1]! : 5000;
        const [few, many] = [LOOKS, 100].map((looks) => ownFog(at!, way, far, loss, half, high, looks)) as [number, number];
        off.push(Math.abs(few - many) / (many + loss)); // what is much weaker than the light of the night is not seen
      }
      expect(Math.max(...off), name).toBeLessThan(0.05);
      expect(off.reduce((sum, o) => sum + o) / off.length, name).toBeLessThan(0.01);
    }
  });

  it('low beams leave the view above the hood dark, high beams put up a wall of light, and a truck driver sees over it', () => {
    expect(wall(CAR, 0, 100, 0)).toBeLessThan(0.1);
    expect(wall(CAR, 6, 100, 0) / 1.41).toBeCloseTo(1, 0); // the simulation of single paths of light gives 1.41
    expect(wall(CAR, 6, 100, 1) / 2.98).toBeCloseTo(1, 0);
    expect(wall(CAR, 2, 100, 1)).toBeGreaterThan(4 * wall(CAR, 2, 100, 0));
    expect(wall(TRUCK, 2, 100, 1)).toBeLessThan(0.25 * wall(CAR, 2, 100, 1));
  });
});

describe('the glow of light that goes astray more than once', () => {
  it('is as bright as in a simulation of single paths of light', () => {
    /** Vehicle, how far one sees, high beams or not, degrees to the side: candela per square metre so many degrees up. */
    const FOUND: [Pick<typeof CAR, 'eye'>, number, number, number, Record<number, number>][] = [
      [CAR, 100, 1, 0, { 2: 0.238, 4: 0.188, 7: 0.118, 10: 0.051, 15: 0.030, 20: 0.025 }],
      [CAR, 200, 1, 0, { 0: 0.297, 2: 0.139, 4: 0.072, 7: 0.029, 10: 0.023, 15: 0.010, 20: 0.008 }],
      [CAR, 100, 0, 0, { 0: 0.087, 2: 0.040, 4: 0.044, 7: 0.021, 10: 0.014, 15: 0.008 }],
      [CAR, 200, 0, 0, { 0: 0.034, 2: 0.023, 4: 0.013, 7: 0.008, 10: 0.006, 15: 0.004 }],
      [TRUCK, 200, 1, 0, { 0: 0.140, 2: 0.075, 4: 0.074, 7: 0.021, 10: 0.015, 15: 0.006 }],
      [CAR, 200, 1, 15, { 1: 0.048, 6: 0.018 }], [CAR, 200, 1, 25, { 1: 0.013, 6: 0.010 }], [CAR, 200, 0, 15, { 1: 0.013, 6: 0.007 }],
    ];
    const off: number[] = [];
    for (const [{ eye }, sight, high, aside, table] of FOUND) for (const [up, light] of Object.entries(table)) {
      const [h, v] = [aside * RAD, Number(up) * RAD];
      const way = [Math.sin(h) * Math.cos(v), Math.sin(v), Math.cos(h) * Math.cos(v)];
      off.push(Math.log2(strayGlow(eye, way, 1000, 3 / sight, high) / light));
    }
    expect(Math.max(...off.map(Math.abs)), 'doublings').toBeLessThan(1.3);
    expect(off.reduce((sum, o) => sum + Math.abs(o), 0) / off.length).toBeLessThan(0.5);
    expect(Math.abs(off.reduce((sum, o) => sum + o, 0)) / off.length).toBeLessThan(0.2);
  });

  it('comes from all the light of both lamps, and is cut off by what stands in the way', () => {
    const lumens = (high: number): number => {
      let sum = 0;
      for (let h = -80; h <= 80; h++) for (let v = -60; v <= 60; v += 0.5) sum += towards(Math.tan(h * RAD), Math.tan(v * RAD), 1, high) * Math.cos(v * RAD) * 0.5 * RAD * RAD;
      return sum;
    };
    expect(lumens(0) / LUMENS.low).toBeCloseTo(1, 1);
    expect(lumens(1) / (LUMENS.low + LUMENS.more)).toBeCloseTo(1, 1);
    const up = (reach: number) => strayGlow(CAR.eye, [0, Math.sin(5 * RAD), Math.cos(5 * RAD)], reach, 0.015, 1);
    expect(up(0)).toBe(0);
    expect(up(3)).toBeLessThan(0.5 * up(60));
  });
});

describe('the halo around a lamp in fog', () => {
  it('is bright close to it and falls off quickly', () => {
    // a lamp of 1,000 candela 50 m away in fog in which one sees 100 m
    for (const [degrees, light] of [[0.5, 47], [1, 10], [2, 2.1], [5, 0.4], [10, 0.13]] as const) {
      const found = (1000 * fogHalo(50, degrees * RAD, 0, 0, 0.03)) / light;
      expect(Math.abs(found - 1), `${degrees} degrees`).toBeLessThan(0.2);
    }
  });

  it('is one band around a long lamp, however many pieces that has been cut into', () => {
    // 1.8 m wide and 7 m away, as the tail lamps of a car in the view from behind
    const wide = 0.9 / 7;
    const row = (pieces: number, reaches: number) => (across: number, along: number) => (
      Array.from({ length: pieces }, (_, k) => fogHalo(7, across, along - wide * ((2 * k + 1) / pieces - 1), reaches, 0.015) / pieces).reduce((sum, v) => sum + v));
    const [points, five, one] = [row(400, 0), row(5, wide / 5), row(1, wide)];
    for (const across of [0.35, 0.7, 1.5, 4]) for (const along of [0, 1, 2, 3.5, 5, 7, 9]) {
      const [a, b, c] = [points, five, one].map((light) => light(across * RAD, along * RAD)) as [number, number, number];
      expect(Math.abs(b / a - 1), `${across} and ${along} degrees`).toBeLessThan(0.08);
      expect(Math.abs(c / b - 1)).toBeLessThan(0.15);
    }
  });
});
