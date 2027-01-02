/**
 * The net of each trail on the real map: what is drawn, what is solid and what the ground says must be one and the same, without a gap between two pieces, and above the land everywhere.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FloatingOrigin } from '../../src/core/origin';
import type { Byway } from '../../src/map/Byway';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import { COLUMNS, NARROWEST, PIECE, ROW, SIDE, type TrailSpot } from '../../src/map/trail/TrailGrid';
import { TRACK, wander } from '../../src/map/trail/obstacles';
import { LIMITS } from '../../src/map/trail/relief';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { trailFixtures } from '../../src/physics/solidTrail';
import { vergeHeight } from '../../src/map/vergeShape';
import { Keepout, type RoadSide } from '../../src/world/plants/Keepout';
import { report, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
let ground: Ground;
let trails: Byway[];
beforeAll(async () => {
  section = (await TestSection.read()).loadAll();
  ground = new Ground(section as unknown as MapSection);
  trails = section.byways.filter(({ kind }) => kind === 'trail');
}, SETUP_MS);
/** Pieces of a trail to look at: all of a short one. */
const pieces = (b: Byway, every = 1): number[] => Array.from({ length: Math.ceil(b.net!.count / every) }, (_, k) => k * every);

describe('the net of a trail', () => {
  it('there are trails, and each has a net', () => {
    expect(trails.length).toBeGreaterThan(0);
    for (const b of section.byways) expect(!!b.net, b.id).toBe(b.kind === 'trail');
  });

  it('has room for its fixed columns everywhere', () => {
    for (const b of trails) for (let s = 0; s <= b.length; s += 1) for (const side of [-1, 1]) expect(b.edge(s, side), `${b.id} at ${s}`).toBeGreaterThan(NARROWEST);
  });

  it('has no gap between two pieces: their common row is the same to the last bit, and what is drawn of it on the graphics card, too', () => {
    for (const b of trails) for (const k of pieces(b, 3)) {
      if (k + 1 >= b.net!.count) continue;
      const [a, c] = [b.net!.piece(k), b.net!.piece(k + 1)];
      for (let v = 0; v < COLUMNS; v++) {
        const u = a.rows * COLUMNS + v;
        expect(a.origin.x + a.x[u]!).toBe(c.origin.x + c.x[v]!);
        expect(a.origin.z + a.z[u]!).toBe(c.origin.z + c.z[v]!);
        expect([a.y[u], a.plain[u], a.rock[u], a.loose[u]]).toEqual([c.y[v], c.plain[v], c.rock[v], c.loose[v]]);
      }
    }
  });

  it('keeps within the limits for which the land is sunk, and its edge lies on the land', () => {
    for (const b of trails) for (const k of pieces(b)) {
      const p = b.net!.piece(k);
      expect(p.landed).toBe(true);
      for (let v = 0; v < p.y.length; v++) {
        expect(p.y[v]! - p.plain[v]!).toBeGreaterThan(-LIMITS.deepest - 1e-4); // heights of 300 m have no more places than that
        expect(p.y[v]! - p.plain[v]!).toBeLessThan(LIMITS.highest + 1e-4);
        if (v % COLUMNS !== 0 && v % COLUMNS !== COLUMNS - 1) continue;
        const land = ground.terrain(p.origin.x + p.x[v]!, p.origin.z + p.z[v]!)!.height;
        expect(Math.abs(p.y[v]! - land), `${b.id} at ${(p.s0 + Math.floor(v / COLUMNS) * ROW).toFixed(0)}`).toBeLessThan(0.12);
      }
    }
  });

  it('lies above the land everywhere, or that would show in the bottom of a rut', () => {
    for (const b of trails) {
      let least = Infinity;
      for (const k of pieces(b)) {
        const p = b.net!.piece(k);
        for (let v = 0; v < p.y.length; v++) {
          if (p.past[v]! > 0) continue;
          const over = p.y[v]! - ground.terrain(p.origin.x + p.x[v]!, p.origin.z + p.z[v]!)!.height;
          if (over < least) least = over;
          expect(over, `${b.id} at ${(p.s0 + Math.floor(v / COLUMNS) * ROW).toFixed(1)}, ${p.d[v]!.toFixed(1)}`).toBeGreaterThan(0.05);
        }
      }
      report(`${b.id}: the land stays ${(least * 100).toFixed(0)} cm below the net`);
    }
  });

  it('gives the same height to whoever asks for a place on the map', () => {
    const spot = {} as TrailSpot;
    for (const b of trails) for (let s = 14; s < b.length - 14; s += 3.7) {
      for (const d of [-1.55, -0.83, 0.07, 0.71, 1.49]) {
        const p = b.offset(s, d);
        b.net!.sample(s, d, spot);
        expect(Math.abs(ground.height(p.x, p.z) - spot.height), `${b.id} at ${s.toFixed(1)}, ${d}`).toBeLessThan(0.02);
        const sample = ground.sample(p.x, p.z)!;
        expect(sample.height).toBe(ground.height(p.x, p.z));
        expect(sample.onRoad).toBe(true);
        expect(Math.hypot(sample.nx, sample.ny, sample.nz)).toBeCloseTo(1, 6);
      }
    }
  });

  it('says which way the ground leans: as it does between two places close by', () => {
    for (const b of trails) for (let s = 20; s < b.length - 20; s += 7.3) {
      const p = b.offset(s, 0.33);
      const { nx, ny, nz, height } = ground.sample(p.x, p.z)!;
      const e = 0.01;
      const [east, south] = [ground.sample(p.x + e, p.z)!, ground.sample(p.x, p.z + e)!];
      if (Math.abs(east.nx - nx) + Math.abs(south.nx - nx) > 1e-6) continue; // on another triangle
      expect((east.height - height) / e).toBeCloseTo(-nx / ny, 1);
      expect((south.height - height) / e).toBeCloseTo(-nz / ny, 1);
    }
  });
});

it('goes under the road that it leaves, and its earth lies along the edge of that in patches', () => {
  const dirt = section.byways.find(({ kind }) => kind === 'dirt')!;
  for (const b of trails) {
    const from = b.joins ? section.road : dirt;
    let [over, under] = [0, 0];
    const p = b.net!.piece(0);
    for (let v = 0; v < p.y.length; v++) {
      if (p.past[v]! > 0) continue;
      const at = from.locate(p.origin.x + p.x[v]!, p.origin.z + p.z[v]!, 20);
      if (!at) continue;
      const edge = from.edge(at.s, at.d);
      const beyond = Math.abs(at.d) - (b.joins ? from.value(at.d < 0 ? 'paved_l' : 'paved_r', at.s) : edge - 1.2);
      const above = p.y[v]! - from.height(at.s, at.d);
      if (beyond < -0.35) expect(above, `${b.id}: under the middle`).toBeLessThan(-0.25);
      else if (beyond > 0 && Math.abs(at.d) < edge) {
        expect(Math.abs(above), `${b.id}: ${beyond.toFixed(1)} m beside it`).toBeLessThan(0.1);
        if (above > 0.005) over++;
        else if (above < -0.005) under++;
      }
    }
    report(`${b.id}: along the edge of the road that it leaves its earth covers ${((100 * over) / (over + under)).toFixed(0)}%`);
    expect(over, b.id).toBeGreaterThan(10);
    expect(under, b.id).toBeGreaterThan(10);
  }
});

it('nothing grows on a trail but low grass where no wheel goes, and that stands on its ground', () => {
  const { road, features, byways, creeks } = section;
  const keepout = new Keepout(road, features, byways, creeks);
  const side = {} as RoadSide;
  for (const b of trails) {
    let [tufts, places] = [0, 0];
    for (let s = 20; s < b.length - 20; s += 2.3) {
      const mid = b.at(s);
      keepout.enter(Math.floor(mid.x / 16) * 16, Math.floor(mid.z / 16) * 16, 16);
      for (const d of [-1.5, -TRACK, -0.3, 0, 0.4, TRACK, 1.6]) {
        const { x, z } = b.offset(s, d);
        expect(keepout.roadside(x, z, 0.4, side), `a bush on ${b.id} at ${s.toFixed(0)}`).toBeNull();
        places++;
        if (!keepout.roadside(x, z, 0, side, true)) continue;
        tufts++;
        expect(Math.abs(side.inner - ground.height(x, z)), `grass on ${b.id} at ${s.toFixed(1)}, ${d}`).toBeLessThan(0.05);
        expect(Math.abs(Math.abs(d - wander(s)) - TRACK), 'in a wheel track').toBeGreaterThan(0.12);
      }
    }
    expect(tufts / places, b.id).toBeGreaterThan(0.05);
    expect(tufts / places, b.id).toBeLessThan(0.6);
  }
});

it('grass beside a trail stands on the strip that joins it to the land, and not half in that', () => {
  const { road, features, byways, creeks } = section;
  const keepout = new Keepout(road, features, byways, creeks);
  const side = {} as RoadSide;
  for (const b of trails) {
    let [places, high] = [0, 0];
    for (let s = 20; s < b.length - 20; s += 7.1) {
      const mid = b.at(s);
      keepout.enter(Math.floor(mid.x / 16) * 16, Math.floor(mid.z / 16) * 16, 16);
      for (const sign of [-1, 1]) for (const past of [0.3, 0.7, 1.4]) {
        const { x, z } = b.offset(s, sign * (b.edge(s, sign) + past));
        if (!keepout.roadside(x, z, 0, side, true) || side.past === Infinity) continue;
        const land = ground.terrain(x, z)!.height;
        const stands = vergeHeight(side.inner, side.outer, side.past, side.reach, land) + side.rough;
        expect(Math.abs(stands - ground.height(x, z)), `${b.id} at ${s.toFixed(1)}, ${past} m beside it`).toBeLessThan(0.13);
        places++;
        high = Math.max(high, stands - land);
      }
    }
    expect(places, b.id).toBeGreaterThan(200);
    expect(high, b.id).toBeGreaterThan(0.3);
  }
});

describe('a trail that is solid', () => {
  let physics: PhysicsWorld;
  const origin = new FloatingOrigin();
  beforeAll(async () => { physics = await PhysicsWorld.create(origin); });
  afterAll(() => physics.dispose());

  it('is where the ground says it is, with no hole, all along', () => {
    const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    for (const b of trails) {
      let worst = 0;
      const fixtures = trailFixtures(physics, b.net!);
      expect(fixtures.length).toBe(Math.ceil(b.net!.length / 4 - 1e-6));
      const long = 40; // metres, so many at a time
      for (let from = 0; from < b.length; from += long) {
        const mid = b.at(from + long / 2);
        origin.focus(mid.x, mid.z);
        physics.step();
        const some = fixtures.slice(Math.max(0, from / 4 - 1), (from + long) / 4 + 1).map((f) => f.make());
        physics.step();
        for (let s = from + 0.1; s < Math.min(from + long, b.length - 0.1); s += 0.5) {
          for (const d of [-1.58, -0.79, 0, 0.77, 1.51]) {
            const p = b.offset(s, d);
            [ray.origin.x, ray.origin.y, ray.origin.z] = [physics.toLocalX(p.x), p.y + 3, physics.toLocalZ(p.z)];
            const hit = physics.world.castRay(ray, 8, true);
            expect(hit, `${b.id} at ${s}, ${d}`).not.toBeNull();
            const at = b.net!.sample(s, d, {} as TrailSpot)!;
            worst = Math.max(worst, Math.abs(p.y + 3 - hit!.timeOfImpact - at.height));
          }
        }
        for (const body of some) physics.removeAtNextStep(body);
      }
      report(`${b.id}: solid ground and net at most ${(worst * 1000).toFixed(1)} mm apart`);
      expect(worst).toBeLessThan(0.01);
    }
  });

  it('is laid anew when the land beside it arrives later', () => {
    const b = trails[0]!;
    const index = Math.floor(b.length / PIECE / 2);
    const fixture = trailFixtures(physics, b.net!)[index * 4]!;
    const p = b.at(index * PIECE + 2);
    const pack = section.manifest.terrain.packs.find((q) => q.tiles.some(([l, i, j]) => l === 0 && i === Math.floor(p.x / 128) && j === Math.floor(p.z / 128)))!;
    section.drop(pack);
    b.net!.forget(index);
    fixture.body = fixture.make();
    const guess = b.net!.piece(index);
    expect(guess.landed).toBe(false);
    expect(fixture.outdated!()).toBe(false);
    section.load(pack);
    const real = b.net!.piece(index);
    expect(real.landed).toBe(true);
    expect(fixture.outdated!()).toBe(true);
    expect(real.y[SIDE]).toBe(guess.y[SIDE]); // the trail itself stays as it was
    fixture.make();
    expect(fixture.outdated!()).toBe(false);
  });
});
