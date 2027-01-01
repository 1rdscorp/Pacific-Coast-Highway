/** The smaller roads that leave the highway, but for the trails (trails.test.ts): do they lie on the land as they should, and can one drive on them, all the way and both ways? */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { features, loadByways, loadRoad } from './helpers';
import { TestSection } from './physicsRig';

let road: RoadPath;
let byways: readonly Byway[];
let section: TestSection;
let ground: Ground;
beforeAll(async () => {
  [road, byways] = [await loadRoad(), (await loadByways()).filter(({ kind }) => kind !== 'trail')];
  section = (await TestSection.read()).loadAll();
  ground = new Ground(section as unknown as MapSection);
}, 120_000);
const along = (b: Byway, step: number) => Array.from({ length: Math.floor(b.length / step) }, (_, k) => k * step);

it('goes to the lighthouse, over the mountains and into the canyon', () => {
  expect(byways.map(({ id }) => id)).toEqual(['point-sur', 'point-sur-summit', 'old-coast-road', 'palo-colorado']);
  const [sur, summit, coast, palo] = byways as [Byway, Byway, Byway, Byway];
  const house = features().buildings.find(({ kind }) => kind === 'lighthouse')!;
  const end = sur.at(sur.length);
  expect(Math.hypot(end.x - house.x, end.z - house.z)).toBeLessThan(45);
  expect(summit.at(summit.length).y).toBeGreaterThan(95);
  expect(Math.max(...coast.ch.y)).toBeGreaterThan(340);
  expect(Math.max(...palo.ch.y)).toBeGreaterThan(300);
  expect([sur, summit, coast, palo].map((b) => b.returns)).toEqual([false, false, true, false]);
});

describe('each of them', () => {
  it('can be driven: not too steep, and no bend too tight', () => {
    for (const b of byways) for (const s of along(b, 2)) {
      const p = b.at(s);
      expect(Math.abs(p.grade), `${b.id} at ${s}`).toBeLessThan(0.19);
      expect(1 / Math.max(1e-6, Math.abs(p.curvature)), `${b.id} at ${s}`).toBeGreaterThan(7.8);
    }
  });

  it('leaves the road that it belongs to without a gap, and without a step', () => {
    for (const b of byways) for (const at of b.returns ? [0, b.length] : [0]) {
      const inward = at ? -1 : 1;
      const p = b.at(at);
      const from = b.joins ? road : byways[0]!;
      const q = from.nearest(p.x, p.z);
      expect(Math.abs(q.d) - from.value(q.d < 0 ? 'paved_l' : 'paved_r', q.s), b.id).toBeLessThan(0.1);
      for (const d of [-1.6, 0, 1.6]) {
        let before: number | null = null;
        for (let s = b.joins ? -3 : 0; s < 40; s += 0.25) { // from the other road on
          const [x, z] = [p.x + p.tx * inward * Math.min(s, 0) - p.tz * d, p.z + p.tz * inward * Math.min(s, 0) + p.tx * d];
          const place = s < 0 ? { x, z } : b.offset(at + inward * s, d);
          const here = ground.sample(place.x, place.z)!;
          expect(here.onRoad, `${b.id} ${at} at ${s}, ${d}`).toBe(true);
          if (before !== null) expect(Math.abs(here.height - before), `${b.id} ${at} at ${s}, ${d}`).toBeLessThan(0.09);
          before = here.height;
        }
      }
    }
  });

  it('is above the land everywhere, so that nothing sticks up through it', () => {
    for (const b of byways) for (const s of along(b, 3)) {
      for (const d of [-1, -0.5, 0, 0.5, 1]) {
        const p = b.offset(s, d * b.edge(s, d));
        const tile = section.finestTile(p.x, p.z)!;
        expect(tile.level, `${b.id} at ${s}`).toBe(0);
        expect(ground.terrain(p.x, p.z)!.height, `${b.id} at ${s}, ${d}`).toBeLessThan(p.y - 0.02);
      }
    }
  });

  it('is what a tyre stands on there: asphalt, or packed dirt', () => {
    for (const b of byways) for (const s of along(b, 25)) {
      if (s < 20 || (b.returns && s > b.length - 20)) continue; // there it is still the other road
      const p = b.offset(s, 0.7);
      const here = ground.sample(p.x, p.z, p.y)!;
      expect(here.height, `${b.id} at ${s}`).toBeCloseTo(p.y, 2);
      expect(here.onRoad).toBe(true);
      expect(['asphalt', b.kind === 'dirt' ? 'packed' : 'asphalt'], `${b.id} at ${s}`).toContain(here.surface);
    }
  });

  it('has no guardrail, sign or house in its way', () => {
    const { guardrails, signs, buildings, solids = [] } = features();
    for (const b of byways) {
      const on = (x: number, z: number, room: number) => { const q = b.locate(x, z, 20); return !!q && q.distance < b.edge(q.s, q.d) + room; };
      for (const { x, z, plates } of signs) expect(on(x, z, 0.2), `${b.id}: ${plates.join()}`).toBe(false);
      for (const { side, s0, s1 } of guardrails) for (let s = s0; s <= s1; s += 1) {
        const p = road.offset(s, (side === 'l' ? -1 : 1) * (road.edge(s, side === 'l' ? -1 : 1) + 0.5));
        expect(on(p.x, p.z, 0.3), `${b.id}: rail at ${s}`).toBe(false);
      }
      for (const h of [...buildings, ...solids]) for (let u = -1; u <= 1; u += 0.2) for (let v = -1; v <= 1; v += 0.2) {
        const [a, c] = [(u * h.w) / 2, (v * h.l) / 2];
        const [cos, sin] = [Math.cos(h.yaw), Math.sin(h.yaw)];
        expect(on(h.x + a * cos + c * sin, h.z - a * sin + c * cos, 0.3), `${b.id}: ${h.name}`).toBe(false);
      }
    }
  });
});

it('the game knows which road one is on', () => {
  const at = MapSectionRoadAt(section, road, byways);
  for (const b of byways) for (const s of [60, b.length / 2]) {
    const p = b.offset(s, 1);
    const on = at(p.x, p.z);
    expect(on.byway?.id).toBe(b.id);
    expect(on.beyond).toBeLessThan(0);
    expect(on.s).toBeCloseTo(s, 0);
  }
  const p = road.offset(21_962, 1.8);
  expect(at(p.x, p.z).byway).toBe(null);
});
/** The real one is a method of MapSection, which needs a browser to be made. */
function MapSectionRoadAt(all: TestSection, highway: RoadPath, small: readonly Byway[]) {
  void all;
  return (x: number, z: number) => MapSectionClass.prototype.roadAt.call({ road: highway, byways: small } as never, x, z);
}
import { MapSection as MapSectionClass } from '../../src/map/MapSection';
