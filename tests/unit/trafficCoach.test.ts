/**
 * The bodies of motorhomes and trailers, as the scripts in tools/models/traffic/coach.mjs draw them: whatever their shape, the skin is whole, and flat sides take
 * few triangles.
 */
import { describe, expect, it } from 'vitest';

type Place = [x: number, y: number, z: number];
interface Skin { p: Place[]; n: Place[]; t: [number, number, number][]; middle(t: number[]): [Place, Place] }
interface Coach { net(): Skin; end(y: number, way: 1 | -1, x?: number): number; wide(y: number, z: number): number }
type Thin = (skin: Skin, zones: string[], limits: { off: number; line: number; bend: () => number; depth: () => number }) => string[];
const load = async (file: string): Promise<Record<string, unknown>> => (await import(/* @vite-ignore */ `${__dirname}/../../tools/models/${file}`)) as Record<string,
unknown>;
const { coach } = (await load('traffic/coach.mjs')) as { coach: (design: object) => Coach };
const { thin } = (await load('shared/thin.mjs')) as { thin: Thin };

const HEM = 0.5;
/** A box with a bed over the cab, whose side is not even round everywhere, and one with a sloping, bowed front and an edge that gets rounder toward it. */
const SHAPES = {
  'a box with a bed over the cab': { half: 1.25, hem: HEM, edge: () => 0.05,
    line: [[-4, HEM], [-4, 3, 0.07], [1.7, 3, 0.5], [2.3, 2.6, 0.4], [2.2, 2, 0.2], [0.4, 1.8], [0.4, HEM]] },
  'a bus with a round front': {
    half: 1.25, hem: HEM, edge: (z: number) => 0.05 + 0.13 * Math.min(1, Math.max(0, z - 2.5)), bow: { front: [0.2, 2.7] },
    line: [[-5, HEM], [-5, 3.5, 0.1], [2.9, 3.5, 0.6], [3.8, 2, 1], [3.9, HEM]],
  },
};

describe.each(Object.entries(SHAPES))('%s', (_, design) => {
  const body = coach(design);
  const skin = body.net();

  it('has no cracks: every edge belongs to two triangles, but for those in the middle and along the open bottom', () => {
    const edges = new Map<string, number>();
    for (const [a, b, c] of skin.t) for (const pair of [[a, b], [b, c], [c, a]]) edges.set(String(pair.sort((i, j) => i - j)), (edges.get(String(pair)) ?? 0) + 1);
    const open = [...edges].filter(([, many]) => many !== 2).map(([pair]) => pair.split(',').map((k) => skin.p[Number(k)]!));
    expect(open.filter((ends) => !ends.every(([x]) => x < 1e-6) && !ends.every(([, y]) => y < HEM + 0.005))).toEqual([]);
    expect(open.length).toBeGreaterThan(20);
  });

  it('looks outwards everywhere', () => {
    const inwards = skin.t.filter((t) => {
      const [a, b, c] = t.map((k) => skin.p[k]!) as [Place, Place, Place];
      const [u, v] = [b.map((q, k) => q - a[k]!), c.map((q, k) => q - a[k]!)] as [Place, Place];
      const [, n] = skin.middle(t);
      return n[0] * (u[1] * v[2] - u[2] * v[1]) + n[1] * (u[2] * v[0] - u[0] * v[2]) + n[2] * (u[0] * v[1] - u[1] * v[0]) < 0;
    });
    expect(inwards).toEqual([]);
  });

  it('is as wide and as long as it is meant to be', () => {
    expect(body.wide(1.5, -1)).toBeCloseTo(1.25, 3);
    expect(body.end(1.5, -1)).toBeCloseTo(design.line[0]![0]!, 3);
    expect(Math.max(...skin.p.map(([, y]) => y))).toBeCloseTo(design.line[1]![1]!, 3);
  });

  it('can be thinned out to a few hundred triangles', () => {
    thin(skin, skin.t.map(() => 'paint'), { off: 0.006, line: 0.005, bend: () => 0.13, depth: () => 0 });
    expect(skin.t.length).toBeLessThan(400);
  });
});
