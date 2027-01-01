/** The trails as the map has them: where they go, how steep, narrow and crooked they are, how they join the roads and lie on the land, and the creeks that cross them. What is laid on top of them is in trailShapes.test.ts. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import type { WaterHere } from '../../src/map/trail/Creeks';
import type { Difficulty } from '../../src/map/types';
import { loadByways, loadRoad } from './helpers';
import { TestSection } from './physicsRig';

/** What each class allows: rise per metre along and across, and half the width, metres. */
const ALLOWED: Record<Difficulty, { grade: number; lean: number; wide: number }> = {
  easy: { grade: 0.18, lean: 0.07, wide: 2.2 }, medium: { grade: 0.335, lean: 0.15, wide: 1.9 }, difficult: { grade: 0.46, lean: 0.37, wide: 1.8 },
};
/** North of this place along the highway there is another plan for the land, metres. */
const KEEP_OUT = 6000;

let road: RoadPath;
let all: readonly Byway[];
let trails: readonly Byway[];
let section: TestSection;
let ground: Ground;
beforeAll(async () => {
  [road, all] = [await loadRoad(), await loadByways()];
  trails = all.filter(({ kind }) => kind === 'trail');
  section = (await TestSection.read()).loadAll();
  ground = new Ground(section as unknown as MapSection);
}, 120_000);
const along = (b: Byway, step: number) => Array.from({ length: Math.floor(b.length / step) }, (_, k) => k * step);
const info = (b: Byway) => section.manifest.byways!.find(({ id }) => id === b.id)!;
const parent = (b: Byway): RoadPath => all.find(({ id }) => id === info(b).from) ?? road;

it('there is an easy, a medium and a difficult one', () => {
  expect(trails.map(({ id, name, short, level, returns }) => [id, name, short, level, returns])).toEqual([
    ['fog-meadow', 'Fog Meadow Trail', 'Fog Meadow', 'easy', true],
    ['steelhead-crossing', 'Steelhead Crossing Trail', 'Steelhead', 'medium', false],
    ['condor-ladder', 'Condor Ladder Trail', 'Condor Ladder', 'difficult', false],
  ]);
  expect(trails.map((b) => info(b).from)).toEqual([undefined, 'old-coast-road', undefined]);
  const [easy, medium, difficult] = trails as [Byway, Byway, Byway];
  expect(Math.max(...easy.ch.y)).toBeGreaterThan(210);
  expect(Math.max(...medium.ch.y)).toBeGreaterThan(360);
  expect(Math.max(...difficult.ch.y)).toBeGreaterThan(320);
  for (const b of trails) expect(b.length).toBeGreaterThan(1200);
});

it('leaves the canyon in the north alone', () => {
  for (const b of trails) for (const s of along(b, 10)) {
    const p = b.at(s);
    expect(road.nearest(p.x, p.z).s, `${b.id} at ${s}`).toBeGreaterThan(KEEP_OUT + 500);
  }
});

describe('each of them', () => {
  it('is as steep, as narrow and as crooked as its class allows, and no more', () => {
    for (const b of trails) {
      const { grade, lean, wide } = ALLOWED[b.level!];
      let steepest = 0;
      for (const s of along(b, 2)) {
        const p = b.at(s);
        steepest = Math.max(steepest, Math.abs(p.grade));
        expect(Math.abs(p.grade), `${b.id} at ${s}`).toBeLessThan(grade);
        expect(1 / Math.max(1e-6, Math.abs(p.curvature)), `${b.id} at ${s}`).toBeGreaterThan(7.5);
        expect(Math.abs(b.value('slope_r', s)), `${b.id} at ${s}`).toBeLessThan(lean);
        for (const side of [-1, 1]) expect(b.edge(s, side), `${b.id} at ${s}`).toBeGreaterThan(wide - 0.01);
      }
      expect(steepest, b.id).toBeGreaterThan(grade * 0.9);
    }
  });

  it('leaves the road that it belongs to without a gap, and without a step', () => {
    for (const b of trails) for (const at of b.returns ? [0, b.length] : [0]) {
      const inward = at ? -1 : 1;
      const p = b.at(at);
      const from = at ? road : parent(b);
      const q = from.nearest(p.x, p.z);
      const paved = from.value(q.d < 0 ? 'paved_l' : 'paved_r', q.s);
      expect(Math.abs(q.d) - (paved || from.edge(q.s, q.d)), b.id).toBeLessThan(0.1);
      for (const d of [-1.5, 0, 1.5]) {
        let before: number | null = null;
        for (let s = -3; s < 40; s += 0.25) { // from the other road on
          const place = s < 0 ? { x: p.x + p.tx * inward * s - p.tz * d, z: p.z + p.tz * inward * s + p.tx * d } : b.offset(at + inward * s, d);
          const here = ground.sample(place.x, place.z)!;
          expect(here.onRoad, `${b.id} ${at} at ${s}, ${d}`).toBe(true);
          if (before !== null) expect(Math.abs(here.height - before), `${b.id} ${at} at ${s}, ${d}`).toBeLessThan(0.1);
          before = here.height;
        }
      }
    }
  });

  it('has room to turn around at its end', () => {
    for (const b of trails.filter(({ returns }) => !returns)) {
      const s = b.length - 10;
      expect(b.edge(s, -1) + b.edge(s, 1), b.id).toBeGreaterThan(15);
      expect(Math.abs(b.at(s).grade), b.id).toBeLessThan(0.06);
    }
  });

  it('lies on fine ground that is sunk deep enough for ruts', () => {
    for (const b of trails) for (const s of along(b, 3)) {
      for (const f of [-1, -0.5, 0, 0.5, 1]) {
        const p = b.offset(s, f * b.edge(s, f));
        const tile = section.finestTile(p.x, p.z)!;
        expect(tile.level, `${b.id} at ${s}`).toBe(0);
        const roads = [road, ...all.filter((other) => other !== b)];
        if (roads.some((other) => { const q = other.nearest(p.x, p.z); return q.distance < other.edge(q.s, q.d) + 4.5; })) continue; // there it goes over into that one
        expect(p.y - ground.terrain(p.x, p.z)!.height, `${b.id} at ${s}, ${f}`).toBeGreaterThan(Math.abs(f) === 1 ? 0.35 : 0.62);
      }
      for (const d of [-45, 45]) {
        const p = b.offset(s, d);
        if (b.nearest(p.x, p.z).distance < 50) expect(section.finestTile(p.x, p.z)!.level, `${b.id} at ${s}, ${d}`).toBe(0);
      }
    }
  });
});

describe('the creeks', () => {
  it('run down, with a point every metre', () => {
    expect(section.features.creeks!.map(({ id }) => id)).toEqual(['little-sur-river', 'canyon-spring', 'meadow-rill', 'field-rill']);
    for (const { id, points } of section.features.creeks!) for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1]!, points[k]!];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1]), `${id} ${k}`).toBeCloseTo(1, 1);
      expect(b[2], `${id} ${k}`).toBeLessThanOrEqual(a[2]);
      expect(Math.min(b[3], b[4]), `${id} ${k}`).toBeGreaterThan(0.1);
    }
  });

  it('have a bed: the ground in the middle lies under the water, and both banks above it', () => {
    for (const { id, points } of section.features.creeks!) for (let k = 2; k < points.length - 2; k++) {
      const [x, z, level, width] = points[k]!;
      expect(level - ground.terrain(x, z)!.height, `${id} ${k}`).toBeGreaterThan(0.02);
      const [a, b] = [points[k - 2]!, points[k + 2]!];
      const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [nx, nz] = [-(b[1] - a[1]) / far, (b[0] - a[0]) / far];
      for (const side of [-1, 1]) {
        let dry = false;
        for (let d = 0; d < width / 2 + 4; d += 0.5) dry ||= ground.terrain(x + side * nx * d, z + side * nz * d)!.height > level - 0.1; // on a steep fall the banks are as coarse as the land
        const meets = section.features.creeks!.some((other) => other.id !== id && other.points.some((p) => Math.hypot(p[0] - x, p[1] - z) < 14));
        if (!meets && !trails.some((t) => t.nearest(x, z).distance < 12)) expect(dry, `${id} ${k} ${side}`).toBe(true);
      }
    }
  });

  it('are as deep as they should be where a trail goes through, and nowhere else wet it', () => {
    const FORDS: Record<string, readonly (readonly [s: number, deep: number])[]> = { 'fog-meadow': [[481, 0.15], [1948, 0.2]], 'steelhead-crossing': [[479, 0.5]], 'condor-ladder': [] };
    const water: WaterHere = { level: 0, speed: 0, tx: 0, tz: 0 };
    for (const b of trails) {
      const fords = FORDS[b.id]!;
      // over the smooth path: how deep it is over the stones of the ford depends on each of them
      const deep = (s: number, d: number): number => { const p = b.offset(s, d); return Math.max(0, (ground.creek(p.x, p.z, water)?.level ?? -Infinity) - p.y); };
      for (const s of along(b, 1)) for (const d of [-1.7, 0, 1.7]) {
        const ford = fords.find(([at]) => Math.abs(s - at) < 9);
        if (!ford) expect(deep(s, d), `${b.id} at ${s}, ${d}`).toBe(0);
        else expect(deep(s, d), `${b.id} at ${s}, ${d}`).toBeLessThan(ford[1] + 0.03);
      }
      for (const [s, most] of fords) {
        expect(deep(s, 0), `${b.id} at ${s}`).toBeCloseTo(most, 1);
        expect(deep(s, 0), `${b.id} at ${s}`).toBeGreaterThan(most - 0.03);
        const level = b.at(s).y + deep(s, 0);
        for (const way of [-1, 1]) expect(Math.max(...[3, 4, 5, 6, 7, 8, 9].map((far) => b.at(s + way * far).y)), `${b.id}: what holds the water at ${s}`).toBeGreaterThan(level + 0.08);
      }
    }
  });
});
