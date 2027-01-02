/** What the shader of the ground makes of a trail, and that it makes the same as ever of everything else. */
import { describe, expect, it } from 'vitest';
import { LOOK, SCAN_NAMES, SCANS } from '../../src/world/terrain/groundLook';
import { GROUND_RULES } from '../../src/world/terrain/groundRules';
import { functionsOf, type Struct, type Value } from './runShader';

interface Here { ground: number[]; roadside: number; bulge?: number; open?: number; high?: number }
const PAINT = SCAN_NAMES.map((name) => [...SCANS[name].paint]);
/** What readInputs() of the shader makes of the numbers at a corner, for the functions that read its results. */
function inputs({ ground, roadside }: Here): Record<string, Value> {
  const at = ground.map((v) => Math.min(1, Math.max(0, v)));
  const trodden = Math.min(1, Math.max(0, -roadside)), trail = trodden >= 0.001 ? 1 : 0;
  return {
    mapped: [at[0]!, at[1]! * (1 - trail), at[2]!, at[3]! * (1 - trodden)], roadside: Math.min(1, Math.max(0, roadside)),
    trodden, soaked: Math.min(1, Math.max(0, -roadside - 1)), worn: at[3]! * trodden, pebbles: at[1]! * trail, leaves: Math.min(1, Math.max(0, trodden - at[2]!)),
  };
}
const shader = (here: Here) => functionsOf(GROUND_RULES, { PAINT, ...inputs(here), vOpen: [here.open ?? 1, here.bulge ?? 0, 1], vGroundAt: [0, here.high ?? 100, 0], vRocks: [0, 0] });
const LEVEL = [0, 1, 0];
const cover = (here: Here, ragged = 0.5): Record<string, number> => shader(here).coverHere!(0, 0, LEVEL, ragged, ragged, [0.5, 0.3]) as Struct as Record<string, number>;
const sum = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0);

describe('the ground of a trail', () => {
  it('reads from a corner what world/trails/patch.ts puts there', () => {
    const text = GROUND_RULES.slice(GROUND_RULES.indexOf('void readInputs()'), GROUND_RULES.indexOf('struct Cover'));
    for (const line of ['trodden = clamp(-vRoadside, 0.0, 1.0)', 'soaked = clamp(-vRoadside - 1.0, 0.0, 1.0)', 'worn = mapped.w * trodden', 'mapped.w *= 1.0 - trodden', 'pebbles = mapped.y * trail', 'mapped.y *= 1.0 - trail', 'leaves = clamp(trodden - mapped.z, 0.0, 1.0)']) expect(text).toContain(line);
  });

  it('is soil with stones, fine and pale in the wheel tracks, and has neither grass nor sand on it', () => {
    const [beside, track] = [cover({ ground: [0, 0.2, 1, 0], roadside: -1 }), cover({ ground: [0, 0, 1, 1], roadside: -1 })];
    expect(beside.earth).toBeGreaterThan(0.9);
    expect(track.gravel).toBeGreaterThan(0.9);
    for (const c of [beside, track]) {
      expect(c.dry! + c.green! + c.sand! + c.cobbles!).toBeLessThan(0.01);
      expect(sum(c)).toBeCloseTo(1, 6);
    }
    const light = (here: Here, c: Record<string, number>) => (shader(here).paintOf!(c as unknown as Value) as number[])[1]!;
    expect(light({ ground: [0, 0, 1, 1], roadside: -1 }, track)).toBeGreaterThan(1.2 * light({ ground: [0, 0.2, 1, 0], roadside: -1 }, beside));
  });

  it('is the gravel of the road where it leaves that, and has round stones in a ford', () => {
    const mouth: Here = { ground: [0, 1, 1, 0], roadside: -1 };
    expect(cover(mouth).gravel).toBeGreaterThan(0.95);
    const gravel = SCANS.gravel.paint;
    (shader(mouth).paintOf!(cover(mouth) as unknown as Value) as number[]).forEach((v, k) => expect(v).toBeCloseTo(gravel[k]!, 2));
    // the stones are wet and pale, and dry ground beside the water has none of them
    const ford: Here = { ground: [0, 0.82, 1, 0], roadside: -2 };
    expect(cover(ford).cobbles).toBeGreaterThan(0.8);
    expect((shader(ford).paintOf!(cover(ford) as unknown as Value) as number[])[1]!).toBeGreaterThan(1.5 * SCANS.cobbles.paint[1]);
    for (const ragged of [0, 0.5, 1]) expect(cover({ ...ford, roadside: -1 }, ragged).cobbles).toBe(0);
  });

  it('has brown leaves on it where its earth is hidden, darker than that, and as brown where there are few', () => {
    const paint = (earth: number): [number, number, number] => {
      const here: Here = { ground: [0, 0, earth, 0], roadside: -1 };
      const c = cover(here);
      if (earth < 0.5) expect(c.dry).toBeGreaterThan(0.9);
      return shader(here).paintOf!({ ...c, dry: 1, earth: 0, gravel: 0 } as unknown as Value) as [number, number, number];
    };
    const [red, green, blue] = paint(0.2);
    expect(red).toBeGreaterThan(1.3 * green);
    expect(green).toBeGreaterThan(1.4 * blue);
    expect(red).toBeLessThan(0.8 * LOOK.trail.soil[0]);
    paint(0.75).forEach((v, k) => expect(v).toBeCloseTo([red, green, blue][k]!, 4));
  });

  it('goes over into the land beside it along a ragged line', () => {
    const half: Here = { ground: [0, 0, 0.5, 0.2], roadside: -0.5 };
    expect(cover(half, 0.9).earth! - cover(half, 0.1).earth!).toBeGreaterThan(0.4);
  });

  it('has dark ruts and pale knobs', () => {
    const at = (bulge: number) => shader({ ground: [0, 0, 1, 0], roadside: -1, bulge }).weathering!(0) as number;
    expect(at(-1)).toBeLessThan(0.8);
    expect(at(1)).toBeGreaterThan(1.2);
  });
});

describe('the ground everywhere else', () => {
  it('is not changed by what trails need', () => {
    const plain = GROUND_RULES.replace('return trampled(c, raggedB);', 'return c;').replace(/mix\((PAINT\[\d\]), vec3\([^)]*\), leaves\)/, '$1').replace(/cobbles \* mix\((PAINT\[\d\]), vec3\([^)]*\), trodden\)/, 'cobbles * $1').replace(/vec3 earth = mix\(.*;\n/, `vec3 earth = PAINT[${SCAN_NAMES.indexOf('earth')}], gravel = PAINT[${SCAN_NAMES.indexOf('gravel')}];\n`);
    expect(plain).not.toContain('trodden * (1.0 - smoothstep(0.86');
    expect(plain).not.toBe(GROUND_RULES);
    expect(plain).not.toContain(LOOK.trail.bed.join(', '));
    for (const roadside of [0, 0.4, 1]) for (const ground of [[0, 0, 0, 0], [0, 0.8, 0.2, 0], [0.3, 0.1, 0.9, 0.4], [0, 0, 1, 1], [1, 0, 0, 0]]) for (const ragged of [0, 0.1, 0.5, 0.9, 1]) for (const high of [2, 100]) {
      const here = { ground, roadside, high };
      const args = [0.2, roadside, [0.1, 0.99, 0], ragged, 1 - ragged, [ragged, 0.6]] as Value[];
      const given = { PAINT, ...inputs(here), vOpen: [0.9, 0.1, 1], vGroundAt: [0, high, 0], vRocks: [0.2, 0.1] };
      const [now, before] = [functionsOf(GROUND_RULES, given), functionsOf(plain, given)];
      const covers = [now, before].map(({ coverHere }) => coverHere!(...args)) as [Value, Value];
      expect(covers[0]).toEqual(covers[1]);
      const [paint, old] = [now, before].map(({ paintOf }) => paintOf!(covers[0]));
      expect(paint).toEqual(old);
      expect(now.weathering!(0.5)).toBeCloseTo(1 + LOOK.rockVariety.bulge * 0.5 * 0.1, 12);
    }
  });
});
