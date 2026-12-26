import { describe, expect, it } from 'vitest';
import type { Spot } from '../../src/world/plants/GroundCover';
import { bushAt, flowersAt, FLOWERS, grassAt, GRASS, iceMat, lushness, mustardAt, type Site } from '../../src/world/plants/habitats';

const site = (more: Partial<Site> = {}): Site => ({ y: 60, steep: 0.2, sunny: 0, shore: -900, brink: 0, road: Infinity, ...more });
const spot = (more: Partial<Spot> = {}): Spot => ({
  r: 90, g: 95, b: 70, bare: 0, scrub: 1, grass: 0, conifer: 0, broadleaf: 0, thicket: 0, greenness: 0.05, darkness: 0, tallness: 0.5, ...more,
});
const BLUFF = site({ y: 25, shore: -90, steep: 0.1 });

/** Shares of each answer over a square of land of 300 m and all throws of the dice. */
function shares<T extends string | number>(at: (x: number, z: number, dice: number) => T): Record<T, number> {
  const out = {} as Record<T, number>;
  let n = 0;
  for (let x = 0; x < 300; x += 7) for (let z = 0; z < 300; z += 7) {
    const name = at(x, z, ((x * 13 + z * 29) % 101) / 101);
    out[name] = (out[name] ?? 0) + 1;
    n++;
  }
  for (const name of Object.keys(out) as T[]) out[name] /= n;
  return out;
}
const bushes = (s: Site, q = spot()) => shares((x, z, dice) => bushAt(x, z, s, q, dice));

describe('where plants grow', () => {
  it('coyote brush nearly everywhere, sagebrush on dry sunny slopes, tall leafy bushes where the photo shows thickets', () => {
    const usual = bushes(site());
    const dry = bushes(site({ steep: 0.6, sunny: 1 }), spot({ greenness: -0.01 }));
    const damp = bushes(site(), spot({ thicket: 1, greenness: 0.16 }));
    expect(usual.coyoteBrush).toBeGreaterThan(0.45);
    expect(dry.sagebrush).toBeGreaterThan(0.45);
    expect(dry.sagebrush).toBeGreaterThan(2 * bushes(site({ steep: 0.6, sunny: -1 }), spot({ greenness: 0.1 })).sagebrush);
    expect(damp.coffeeberry).toBeGreaterThan(0.5);
  });

  it('lizard tail on the bluffs, monkeyflower on steep cuts, and hardly any of them elsewhere', () => {
    const [inland, sea, cut] = [bushes(site()), bushes(BLUFF), bushes(site({ steep: 1 }))];
    expect(sea.lizardTail).toBeGreaterThan(0.18);
    expect(inland.lizardTail ?? 0).toBeLessThan(0.05);
    expect(cut.monkeyflower).toBeGreaterThan(0.12);
    expect(inland.monkeyflower ?? 0).toBeLessThan(0.05);
  });

  it('ice plant in patches by the sea, most of all on the brink of cliffs, never inland or in the spray', () => {
    const cover = (s: Site) => {
      let sum = 0;
      for (let x = 0; x < 600; x += 5) for (let z = 0; z < 600; z += 5) sum += iceMat(x, z, s, spot()) > 0.5 ? 1 : 0;
      return sum / 120 ** 2;
    };
    const [flat, brink] = [cover(BLUFF), cover({ ...BLUFF, brink: 1 })];
    expect(flat).toBeGreaterThan(0.06);
    expect(flat).toBeLessThan(0.4);
    expect(brink).toBeGreaterThan(1.8 * flat);
    expect(cover(site())).toBe(0);
    expect(cover({ ...BLUFF, y: 3 })).toBe(0);
  });

  it('weeds beside the road, greener grass by the sea than on dry slopes inland', () => {
    const rows = (s: Site, q: Spot) => shares((x, z, dice) => grassAt(s, lushness(x, z, s, q), dice));
    const pasture = spot({ grass: 1, scrub: 0, greenness: -0.04 });
    const [verge, dry, sea] = [rows(site({ road: 1 }), pasture), rows(site({ sunny: 1, steep: 0.4 }), pasture), rows(BLUFF, spot({ grass: 1, scrub: 0, greenness: 0.03 }))];
    expect(verge[GRASS.weeds]).toBeGreaterThan(0.3);
    expect(dry[GRASS.weeds] ?? 0).toBe(0);
    expect(dry[GRASS.dry]).toBeGreaterThan(0.45);
    expect((sea[GRASS.green] ?? 0) + (sea[GRASS.mixed] ?? 0)).toBeGreaterThan(0.6);
  });

  it('flowers are accents: in patches, never more than one plant in seven, daisies and paintbrush only by the sea', () => {
    let [most, sum, n] = [0, 0, 0];
    const kinds = { sea: new Set<number>(), inland: new Set<number>() };
    for (let x = 0; x < 400; x += 5) for (let z = 0; z < 400; z += 5) {
      const f = flowersAt(x, z, { ...BLUFF, road: 1 });
      most = Math.max(most, f.chance);
      sum += f.chance;
      n++;
      for (const [set, place] of [[kinds.sea, BLUFF], [kinds.inland, site()]] as const) {
        const here = flowersAt(x, z, place);
        if (here.chance > 0) set.add(here.kind);
      }
    }
    expect(most).toBeLessThan(0.23);
    expect(sum / n).toBeLessThan(1 / 7);
    expect(kinds.sea.has(FLOWERS.seasideDaisy) && kinds.sea.has(FLOWERS.paintbrush)).toBe(true);
    expect([...kinds.inland].sort()).toEqual([FLOWERS.poppy, FLOWERS.yellowDaisy]);
  });

  it('mustard likes the ground beside the road', () => {
    const mean = (s: Site) => {
      let sum = 0;
      for (let x = 0; x < 400; x += 5) for (let z = 0; z < 400; z += 5) sum += mustardAt(x, z, s, spot({ grass: 1 }));
      return sum / 80 ** 2;
    };
    expect(mean(site({ road: 2 }))).toBeGreaterThan(5 * mean(site()));
    expect(mean(site({ road: 0 }))).toBeLessThan(0.01); // it would lean over the road
  });
});
