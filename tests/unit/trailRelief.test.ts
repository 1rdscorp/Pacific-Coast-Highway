/** The shape of trails: does every kind of obstacle do what trails.json says of it, and nothing that a vehicle or the map could not take? */
import { describe, expect, it } from 'vitest';
import { EASES, TRACK, type Relief, type Stretch } from '../../src/map/trail/obstacles';
import { LIMITS, TrailRelief } from '../../src/map/trail/relief';

const LENGTH = 200;
const EDGE = 1.9;
const KINDS = Object.keys(EASES) as Stretch['kind'][];
const HIGH: Record<Stretch['kind'], number> = { ruts: 0.25, gully: 0.3, ledge: 0.45, rocks: 0.4, holes: 0.3, slab: 0.2, stones: 0.1, lean: 0.2, bar: 0.2, ford: 0.12, grass: 0.9, leaves: 0.8, wash: 0.25 };
const one = (kind: Stretch['kind'], more: Partial<Stretch> = {}): Stretch => ({ kind, from: 90, to: 110, high: HIGH[kind], seed: 3, ...more });
const make = (obstacles: Stretch[], rough = 0.07, returns = false) => new TrailRelief({ rough, obstacles }, LENGTH, returns);
const at = (relief: TrailRelief, s: number, d: number): Relief => relief.at(s, d, EDGE, EDGE, {} as Relief);
/** Every 10 cm along and across a stretch of trail. */
function *places(from: number, to: number, wide = EDGE): Generator<[s: number, d: number]> {
  for (let s = from; s <= to + 1e-6; s += 0.1) for (let d = -wide; d <= wide + 1e-6; d += 0.1) yield [s, d];
}
const range = (relief: TrailRelief, from: number, to: number): [low: number, high: number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const [s, d] of places(from, to)) {
    const h = at(relief, s, d).high;
    [low, high] = [Math.min(low, h), Math.max(high, h)];
  }
  return [low, high];
};

describe('the relief of a trail', () => {
  it('is the same every time, and where nothing is said about it only a little rough', () => {
    const [a, b] = [make([one('slab')]), make([one('slab')])];
    for (const [s, d] of places(88, 112)) expect(at(a, s, d)).toEqual(at(b, s, d));
    const [low, high] = range(make([]), 20, 180);
    expect(high - low).toBeGreaterThan(0.03);
    expect(high - low).toBeLessThan(0.1);
  });

  it('is as smooth as the road where it leaves that, and where it comes back to one', () => {
    const all = [one('ruts', { from: 0, to: LENGTH })];
    for (const [s, returns] of [[0, false], [0, true], [LENGTH, true]] as const) {
      for (let d = -EDGE; d <= EDGE; d += 0.1) expect(at(make(all, 0.07, returns), s, d)).toMatchObject({ high: expect.closeTo(0, 9) as number, rock: 0, loose: 1 });
    }
    expect(Math.min(...Array.from(places(LENGTH - 1, LENGTH), ([s, d]) => at(make(all), s, d).high))).toBeLessThan(-0.04); // a dead end is not smoothed
  });

  it('dies away beside the trail', () => {
    for (const kind of KINDS) {
      const relief = make([one(kind)]);
      for (let s = 90; s < 110; s += 0.1) for (const d of [-EDGE - 0.9, EDGE + 0.9]) expect(at(relief, s, d)).toMatchObject({ high: 0, rock: 0, loose: 0 });
    }
  });

  it.each(KINDS)('%s: no step at either end, no steeper than a ledge, and no more than the map has room for', (kind) => {
    const o = one(kind, { from: 90, to: kind === 'ledge' ? 98 : kind === 'bar' || kind === 'gully' ? 94 : 110 });
    const [relief, plain] = [make([o]), make([])];
    const own = (s: number, d: number): number => at(relief, s, d).high - at(plain, s, d).high;
    for (let d = -EDGE; d <= EDGE; d += 0.05) for (const s of [o.from - 0.01, o.from + 0.01, o.to - 0.01, o.to + 0.01]) expect(Math.abs(own(s, d))).toBeLessThan(0.02);
    let steepest = 0;
    for (const [s, d] of places(o.from, o.to)) {
      const h = own(s, d);
      expect(h).toBeGreaterThan(-LIMITS.deepest);
      expect(h).toBeLessThan(LIMITS.highest);
      steepest = Math.max(steepest, Math.abs(own(s + 0.1, d) - h) / 0.1, Math.abs(own(s, d + 0.1) - h) / 0.1);
    }
    expect(steepest).toBeLessThan(kind === 'ledge' ? 5.5 : kind === 'ruts' ? 3.2 : 2.1);
  });

  it('has ruts where the wheels of everybody go, as deep as is said, with a ridge between them', () => {
    const relief = make([one('ruts', { from: 40, to: 160, high: 0.2 })], 0);
    let [deep, ridge] = [0, 0];
    const rows = Array.from({ length: 200 }, (_, k) => 50 + k * 0.5);
    for (const s of rows) {
      const along = (from: number, to: number) => Array.from({ length: 30 }, (_, k) => at(relief, s, from + ((to - from) * k) / 29).high);
      deep += Math.min(...along(-TRACK - 0.35, -TRACK + 0.35), ...along(TRACK - 0.35, TRACK + 0.35)) / rows.length;
      ridge += Math.max(...along(-0.3, 0.3)) / rows.length;
    }
    expect(-deep).toBeGreaterThan(0.15);
    expect(-deep).toBeLessThan(0.24);
    expect(ridge).toBeGreaterThan(-0.01);
  });

  it('has ledges as high as is said on average, with a lower place to get up, and a face that leans back if that is wanted', () => {
    const ledge = (size?: number) => make([one('ledge', { from: 96, to: 104, high: 0.4, size })], 0);
    const faces = (relief: TrailRelief): { step: number; long: number }[] => Array.from({ length: 19 }, (_, k) => {
      const line = Array.from({ length: 160 }, (_, q) => at(relief, 96 + q * 0.05, (k - 9) * 0.2).high);
      const top = line.indexOf(Math.max(...line)), foot = line.indexOf(Math.min(...line.slice(0, top)));
      return { step: line[top]! - line[foot]!, long: (top - foot) * 0.05 };
    });
    const usual = faces(ledge());
    const mean = usual.reduce((sum, { step }) => sum + step, 0) / usual.length;
    expect(mean).toBeGreaterThan(0.33);
    expect(mean).toBeLessThan(0.47);
    expect(Math.min(...usual.map(({ step }) => step))).toBeLessThan(0.8 * Math.max(...usual.map(({ step }) => step)));
    const leaning = faces(ledge(0.9));
    for (const [k, { long }] of leaning.entries()) expect(long).toBeGreaterThan(usual[k]!.long + 0.3);
  });

  it('has holes with a damp bottom and a bare rim, and none of that where nobody has dug', () => {
    const [relief, plain] = [make([one('holes', { high: 0.5 })], 0), make([], 0)];
    const all = Array.from(places(92, 108, 1.5), ([s, d]) => at(relief, s, d));
    const share = (some: Relief[], of: 'damp' | 'worn') => some.reduce((sum, here) => sum + here[of], 0) / some.length;
    const [bottom, rim] = [all.filter(({ high }) => high < -0.12), all.filter(({ high }) => high > 0.03 && high < 0.13)];
    expect(bottom.length).toBeGreaterThan(300);
    expect(share(bottom, 'damp')).toBeGreaterThan(0.85);
    expect(share(rim, 'damp')).toBeLessThan(0.15);
    expect(share(rim, 'worn')).toBeGreaterThan(share(bottom, 'worn') + 0.2);
    for (const [s, d] of places(92, 108)) expect(at(plain, s, d).damp).toBe(0);
    // dents of a hand's depth stay dry
    expect(Math.max(...Array.from(places(92, 108), ([s, d]) => at(make([one('holes', { high: 0.05 })], 0), s, d).damp))).toBeLessThan(0.1);
  });

  it('has no gravel where it leaves a dirt road, but is as worn as that, and has less grass on its first metres than further on', () => {
    const relief = new TrailRelief({ rough: 0.07, grass: 0.9, obstacles: [] }, 2000, false, true);
    for (const [s, d] of places(0, 6)) {
      expect(at(relief, s, d).loose).toBeLessThan(0.8);
      if (s < 1) expect(at(relief, s, d).worn).toBeGreaterThan(0.7);
    }
    const grown = (from: number) => { const all = Array.from(places(from, from + 15), ([s, d]) => at(relief, s, d).grown); return all.reduce((a, b) => a + b, 0) / all.length; };
    expect(grown(15)).toBeLessThan(0.3 * grown(150));
  });

  it('has the circle of everybody who has turned round at a dead end, with grass left in its middle', () => {
    const [wide, relief] = [9, make([], 0)];
    const turn = (r: number, angle: number): Relief => relief.at(LENGTH - 10 + r * Math.cos(angle), r * Math.sin(angle), wide, wide, {} as Relief);
    const mean = (r: number, of: 'worn' | 'grown') => Array.from({ length: 48 }, (_, k) => turn(r, (k * Math.PI) / 24)[of]).reduce((a, b) => a + b, 0) / 48;
    for (const track of [5.5 - TRACK, 5.5 + TRACK]) expect(mean(track, 'worn')).toBeGreaterThan(2 * mean(3, 'worn') + 0.2);
    expect(mean(1, 'grown')).toBeGreaterThan(0.5);
    expect(mean(5.5 - TRACK, 'grown')).toBeLessThan(0.2);
  });
});
