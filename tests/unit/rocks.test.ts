import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GRAPHICS, type QualityName } from '../../src/config/graphics';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { MapSection } from '../../src/map/MapSection';
import { besideRoad, LIFT } from '../../src/map/vergeShape';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { RockColliders } from '../../src/physics/RockColliders';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { Keepout } from '../../src/world/plants/Keepout';
import { Rocks } from '../../src/world/rocks/Rocks';
import { ROCK_CHANGES_GLSL } from '../../src/world/rocks/rockShader';
import { rockShape } from '../../src/world/rocks/rockShape';
import { ROCK_SQUARE, Scatter, SHAPES, type Rock } from '../../src/world/rocks/scatter';
import type { Terrain } from '../../src/world/terrain/Terrain';
import { readBuffer, repeat } from './helpers';
import { CELLS, Land } from './land';
import { functionsOf } from './runShader';

let land: Land;
let section: MapSection;
let scatter: Scatter;
/** All rocks beside the route, found in every seventh place along it. */
const beside: Rock[] = [];

/** Rocks of the square around a map position. */
async function at(x: number, z: number, which = scatter): Promise<Rock[]> {
  const [i, j] = [Math.floor(x / CELLS), Math.floor(z / CELLS)];
  if (!land.has(0, i, j)) return [];
  return which.square(Math.floor(x / ROCK_SQUARE) * ROCK_SQUARE, Math.floor(z / ROCK_SQUARE) * ROCK_SQUARE, await land.tile(0, i, j));
}

beforeAll(async () => {
  land = await Land.open();
  section = await land.section();
  scatter = new Scatter(section, new Keepout(section.road, section.features));
  const { road } = section;
  const seen = new Set<string>();
  for (let s = 40; s < road.length; s += 230) {
    for (const d of [-24, -8, 8, 24]) {
      const { x, z } = road.offset(s, d);
      const key = `${Math.floor(x / ROCK_SQUARE)} ${Math.floor(z / ROCK_SQUARE)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      beside.push(...await at(x, z));
    }
  }
});

describe('loose rocks', () => {
  it('lie the same way every time, and there are plenty', async () => {
    expect(beside.length).toBeGreaterThan(1500);
    expect(beside.filter((r) => r.size > 0.5).length).toBeGreaterThan(40);
    const { x, z } = section.road.offset(9310, -9);
    const once = await at(x, z);
    expect(once.length).toBeGreaterThan(10);
    expect(await at(x, z)).toEqual(once);
  });

  it('keep off the road, its shoulders and its bridges, and leave bends in view', () => {
    const { road } = section;
    let near = 0;
    for (const r of beside) {
      const q = road.locate(r.x, r.z, 60);
      if (!q) continue;
      if (road.isBridge(q.s)) {
        expect(Math.abs(q.d)).toBeGreaterThan(6);
        continue;
      }
      const gap = Math.abs(q.d) - road.edge(q.s, q.d);
      // stones that nobody would swerve for may lie right beside the gravel
      expect(gap - r.size, `rock at s ${q.s.toFixed(0)}, d ${q.d.toFixed(1)}`).toBeGreaterThan(r.size < 0.13 ? 0.02 : 0.3);
      if (gap > 8) continue;
      near++;
      const top = r.y + 0.66 * r.size;
      const seat = Math.max(road.height(q.s, q.d) + 0.9, r.ground + 0.45);
      expect(top, `top of the rock at s ${q.s.toFixed(0)}, d ${q.d.toFixed(1)}`).toBeLessThan(seat);
    }
    expect(near).toBeGreaterThan(150);
  });

  it('lie in the ground, neither above it nor under it', () => {
    for (const r of beside) {
      expect(r.y - 0.4 * r.size, 'its lower side').toBeLessThan(r.ground);
      expect(r.y + 0.4 * r.size, 'its upper side').toBeGreaterThan(r.ground);
      expect(Math.hypot(...r.turn)).toBeCloseTo(1, 5);
      expect(r.shape).toBeGreaterThanOrEqual(0);
      expect(r.shape).toBeLessThan(SHAPES);
    }
  });

  it('are not covered by the strip that joins the gravel to the land', () => {
    const { road } = section;
    let near = 0;
    for (const r of beside) {
      const q = road.locate(r.x, r.z, 60);
      if (!q || road.isBridge(q.s)) continue;
      const beyond = Math.abs(q.d) - road.edge(q.s, q.d);
      if (beyond > road.verge - 0.1) continue;
      near++;
      const strip = besideRoad(road, q.s, Math.sign(q.d), beyond, r.ground - LIFT);
      expect(r.y + 0.6 * r.size, `rock at s ${q.s.toFixed(0)}, d ${q.d.toFixed(1)}`).toBeGreaterThan(strip);
    }
    expect(near).toBeGreaterThan(200);
  });

  it('lie as the ground leans, so that nobody sees one from below', () => {
    let [steep, large] = [0, 0];
    for (const { turn: [x, y, z, w], lean: [gx, gz], size } of beside) {
      const upright = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)] as const;
      const along = (upright[1] - gx * upright[0] - gz * upright[2]) / Math.hypot(1, gx, gz); // 1 where the rock stands square on the ground
      expect(along).toBeGreaterThan(Math.cos((40.5 * Math.PI) / 180));
      if (size > 1) expect(along).toBeGreaterThan(Math.cos((18.5 * Math.PI) / 180));
      if (Math.hypot(gx, gz) > 0.5) steep++;
      if (size > 1) large++;
    }
    expect(steep).toBeGreaterThan(100);
    expect(large).toBeGreaterThan(5);
  });

  it('none hides a sign or lies in a house', () => {
    const keepout = new Keepout(section.road, section.features);
    let signs = 0;
    for (const q of section.features.signs) {
      for (const r of beside) if (Math.hypot(r.x - q.x, r.z - q.z) < 1.2 + r.size) expect(r.y + 0.66 * r.size).toBeLessThan(q.y + 0.6);
      signs++;
    }
    expect(signs).toBeGreaterThan(50);
    for (const r of beside) {
      keepout.enter(Math.floor(r.x / ROCK_SQUARE) * ROCK_SQUARE, Math.floor(r.z / ROCK_SQUARE) * ROCK_SQUARE, ROCK_SQUARE);
      expect(keepout.blocks(r.x, r.y, r.z, r.size, r.size)).toBe(false);
    }
  });

  it('Low has fewer of them, but none that the others do not have', async () => {
    const few = new Scatter(section, new Keepout(section.road, section.features), 0.12);
    let [all, left] = [0, 0];
    for (let s = 9100; s < 9500; s += 30) {
      const { x, z } = section.road.offset(s, -10);
      const [high, low] = [await at(x, z), await at(x, z, few)];
      all += high.length;
      left += low.length;
      for (const r of low) expect(high).toContainEqual(r);
    }
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThan(all / 3);
  });
});

describe('the model of a rock', () => {
  /** Stone below and moss on top of it, which is an object of its own, moved, turned and made larger in Blender; the same in one level of detail as in the other. */
  const model = new THREE.Group();
  for (const [name, corners] of [['lod0', 12], ['lod2', 6]] as const) {
    const level = Object.assign(new THREE.Group(), { name });
    const stone = new THREE.Mesh(new THREE.SphereGeometry(1, corners, 6), new THREE.MeshStandardMaterial());
    const moss = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2).toNonIndexed(), new THREE.MeshStandardMaterial());
    moss.geometry.deleteAttribute('normal');
    moss.position.set(0, 1.3, 0);
    moss.rotation.z = Math.PI / 4;
    moss.scale.setScalar(2);
    level.add(stone, moss);
    model.add(level);
  }

  it('arrives whole when it is made of several objects and materials', () => {
    for (const [level, triangles] of [[0, 12 * 10], [2, 6 * 10], [1, 12 * 10]] as const) {
      const { index, attributes: { position, normal } } = rockShape(model, level);
      expect(index!.count / 3, `level ${level}`).toBe(triangles + 12);
      const top = Math.max(...Array.from({ length: index!.count }, (_, k) => position!.getY(index!.getX(k))));
      expect(top).toBeCloseTo(1.3 + 0.2 * Math.SQRT2, 5);
      for (let k = 0; k < normal!.count; k++) expect(Math.hypot(normal!.getX(k), normal!.getY(k), normal!.getZ(k))).toBeCloseTo(1, 4);
    }
    expect(() => rockShape(new THREE.Group(), 0)).toThrow('no mesh');
  });
});

describe('rocks beside a moving car', () => {
  /** Metres of road that are driven, and how far from its middle a rock is still beside it. */
  const [FROM, TO, BESIDE] = [9180, 9330, 14];
  /** One frame at 60 mph, metres. */
  const STEP = 26.8 / 60;
  /** So far ahead of the car, at least, everything has come out of the ground, metres. */
  const DONE: Record<QualityName, number> = { low: 35, medium: 45, high: 55 };
  const shapes: THREE.Group[] = [];
  beforeAll(async () => {
    const from = resolve(import.meta.dirname, '../../public/models/rocks');
    for (let k = 1; k <= SHAPES; k++) shapes.push((await new GLTFLoader().parseAsync(readBuffer(resolve(from, `rock-${k}.glb`)), '')).scene);
    const pen = { drawImage: () => {}, clearRect: () => {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return pen; } });
    for (let s = FROM - 200; s < TO + 200; s += 40) for (let d = -160; d <= 160; d += 40) {
      const { x, z } = section.road.offset(s, d);
      const [i, j] = [Math.floor(x / CELLS), Math.floor(z / CELLS)];
      if (land.has(0, i, j)) await land.tile(0, i, j);
    }
  });
  afterAll(() => vi.unstubAllGlobals());

  /** A rock as it is drawn in one frame: with which model, up to how far away that is, how far ahead of the car it lies, metres, and whether that is beside the road. */
  interface Drawn { size: number; away: number; ahead: number; beside: boolean; model: THREE.BufferGeometry; far: number; throws: boolean }
  interface Inside { batches: { count: number; place: Float32Array; mesh: THREE.Mesh }[][] }
  /** What the shader makes of that. */
  const shader = (quality: QualityName) => {
    const { perSize, least, most } = GRAPHICS[quality].rocks;
    const { grownAt, turnedAt, throwsAt } = functionsOf(ROCK_CHANGES_GLSL, { uRockReach: [perSize, least, most] }) as Record<string, (...numbers: number[]) => number>;
    return { grown: (r: Drawn) => grownAt!(r.away, r.size), turned: (r: Drawn) => turnedAt!(r.away, r.far), shadow: (r: Drawn) => Number(r.throws) * r.size * throwsAt!(r.away, r.size) };
  };

  /** All rocks in every frame of a drive, each under its place on the map. */
  async function* drive(quality: QualityName): AsyncGenerator<Map<string, Drawn>> {
    const { road } = section;
    const graphics = GRAPHICS[quality];
    const map = { ...section, features: { ...section.features, pullouts: [] }, refs: new Map(), events: { on: () => () => {} } };
    const ctx = { section: map, graphics, root: new THREE.Group(), models: { get: async (name: string) => shapes[Number(name.at(-1)) - 1]! } } as unknown as WorldContext;
    const rocks = new Rocks(ctx, { style: { kind: 'full', uniforms: {} } } as unknown as Terrain, graphics.rocks);
    const { batches } = await vi.waitUntil(() => { const { batches } = rocks as unknown as Inside; return batches.length > 0 && { batches }; });
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0); // how much time laying them out takes is another matter
    const beside = new Map<string, boolean>();
    for (let s = FROM; s < TO; s += STEP) {
      const [{ x, y, z }, { tx, tz }] = [road.offset(s, 1.8), road.at(s)];
      rocks.update({ x, y: y + 1.3, z } as ViewInfo);
      const now = new Map<string, Drawn>();
      for (const { count, place, mesh: { geometry: model, position, castShadow } } of batches.flat()) {
        const lean = model.attributes.aLean;
        for (let k = 0; k < count; k++) {
          const [px, py, pz, size] = [place[k * 4]! + position.x, place[k * 4 + 1]!, place[k * 4 + 2]! + position.z, place[k * 4 + 3]!];
          const key = `${px.toFixed(2)} ${pz.toFixed(2)}`;
          if (lean!.array[k * 4 + 2]) throw new Error('the pattern on a loose rock of the land is that of a cliff'); // finer ones are for trails
          if (!beside.has(key)) beside.set(key, Math.abs(road.nearest(px, pz).d) < BESIDE);
          const away = Math.hypot(px - x, py - y - 1.3, pz - z);
          now.set(key, { size, away, ahead: (px - x) * tx + (pz - z) * tz, beside: beside.get(key)!, model, far: model.attributes.aFar!.getX(0) * size, throws: castShadow });
        }
      }
      yield now;
    }
    clock.mockRestore();
    rocks.dispose();
  }

  /** The surface of a model that has turned so far into the next one, in half widths. */
  function surface({ attributes: { position, aNext }, index }: THREE.BufferGeometry, turned: number): THREE.Triangle[] {
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(position!, index!.getX(k)).lerp(new THREE.Vector3().fromBufferAttribute(aNext!, index!.getX(k)), turned);
    return Array.from({ length: index!.count / 3 }, (_, t) => new THREE.Triangle(at(t * 3), at(t * 3 + 1), at(t * 3 + 2)));
  }

  /** How far one surface lies from another, from the nearest place to the furthest. */
  function apart(one: THREE.Triangle[], other: THREE.Triangle[]): number[] {
    const near = new THREE.Vector3();
    const from = (list: THREE.Triangle[], to: THREE.Triangle[]) => list.flatMap((t) => [t.a, t.b, t.c, t.getMidpoint(new THREE.Vector3())]).map((p) => {
      let least = Infinity;
      for (const t of to) least = Math.min(least, t.closestPointToPoint(p, near).distanceToSquared(p));
      return Math.sqrt(least);
    });
    return [...from(one, other), ...from(other, one)].sort((a, b) => a - b);
  }

  it.each(['low', 'medium', 'high'] as const)('come out of the ground far ahead of it, and bit by bit, on %s', async (quality) => {
    const { grown } = shader(quality);
    let before: Map<string, number> | null = null;
    let [nearest, most, came] = [Infinity, 0, 0];
    for await (const rocks of drive(quality)) {
      const now = new Map([...rocks].filter(([, r]) => r.beside).map(([key, r]) => [key, grown(r)]));
      for (const [key, share] of before ? now : []) {
        const old = before!.get(key) ?? 0;
        const { ahead, away } = rocks.get(key)!;
        most = Math.max(most, Math.abs(share - old));
        if (ahead < 0 || old === 1 || share < 1) continue;
        nearest = Math.min(nearest, away);
        came++;
      }
      before = now;
    }
    expect(came).toBeGreaterThan(quality === 'low' ? 5 : 100);
    expect(nearest, 'metres to the nearest one that has only just come out').toBeGreaterThan(DONE[quality] - 1);
    expect(most, 'share of a rock that comes in one frame').toBeLessThan(0.02);
  });

  it.each(['low', 'medium', 'high'] as const)('keep their shape and their shadow when a simpler model takes over from another, or that from it, on %s', async (quality) => {
    const { turned, shadow } = shader(quality);
    const known = new Map<string, number[]>();
    let before: Map<string, Drawn> | null = null;
    let [changes, average, most, shade] = [0, 0, 0, 0];
    for await (const now of drive(quality)) {
      for (const [key, r] of before ? now : []) {
        const old = before!.get(key);
        if (!old || old.model === r.model) continue;
        changes++;
        const [from, to] = [old, r].map((q) => ({ model: q.model, turned: Math.round(turned(q) * 10) / 10 }));
        const pair = [from!, to!].map((q) => `${q.model.uuid} ${q.turned}`).join();
        if (!known.has(pair)) known.set(pair, apart(surface(from!.model, from!.turned), surface(to!.model, to!.turned)));
        const list = known.get(pair)!;
        average = Math.max(average, (r.size * list.reduce((sum, v) => sum + v, 0)) / list.length);
        most = Math.max(most, r.size * list[Math.floor(0.9 * list.length)]!);
        shade = Math.max(shade, Math.abs(shadow(r) - shadow(old)));
      }
      before = now;
    }
    expect(changes).toBeGreaterThan(quality === 'low' ? 5 : 100);
    expect(average, 'metres that the surface of a rock moves in one frame').toBeLessThan(0.01);
    expect(most, 'the same for all but a tenth of it').toBeLessThan(0.03);
    expect(shade, 'metres that its shadow gets wider to each side').toBeLessThan(0.06);
  });
});

describe('rocks and vehicles', () => {
  it('rocks are solid where they are drawn, and let go of behind the vehicle', async () => {
    const physics = await PhysicsWorld.create(new FloatingOrigin());
    const rocks = beside.filter((r) => r.size > 0.3).slice(0, 60);
    const ground = {
      near: (x: number, z: number, reach: number, size: number) => rocks.filter((r) => r.size >= size && Math.hypot(r.x - x, r.z - z) < reach),
      corners: () => null,
    };
    const solid = new RockColliders(physics, ground);
    for (const r of rocks) {
      for (let k = 0; k < 30; k++) solid.update(r.x + 3, r.z);
      physics.step();
      const from = r.y + 6;
      const down = new RAPIER.Ray({ x: physics.toLocalX(r.x), y: from, z: physics.toLocalZ(r.z) }, { x: 0, y: -1, z: 0 });
      const hit = physics.world.castRay(down, 20, true, undefined, COLLIDES.barrier);
      expect(hit, `rock at ${r.x.toFixed(1)}, ${r.z.toFixed(1)}`).not.toBeNull();
      expect(from - hit!.timeOfImpact, 'its top').toBeGreaterThan(r.y + 0.3 * r.size);
      expect(from - hit!.timeOfImpact, 'its top').toBeLessThan(r.y + 3.2);
    }
    solid.update(1e6, 1e6);
    physics.step();
    expect(physics.world.bodies.len()).toBe(0);
    // never many at once
    const many = new RockColliders(physics, { near: () => rocks, corners: () => null });
    many.update(0, 0);
    physics.step();
    expect(physics.world.bodies.len()).toBeLessThan(10);
    const updates = repeat(() => many.update(0, 0), () => physics.world.bodies.len() === rocks.length);
    expect(updates).toBeLessThan(20);
    many.dispose();
    physics.step();
    // the scenery is made afresh around somebody who stands on one of them: they are solid as soon as they are there, and he is told when
    const few = rocks.slice(0, 5);
    const fresh = { missing: true, near: () => (fresh.missing ? [] : few), corners: () => null };
    const again = new RockColliders(physics, fresh);
    const told = Array.from({ length: 7 }, (_, k) => {
      fresh.missing = k < 5;
      return [again.update(0, 0), physics.world.bodies.len()];
    });
    expect(told).toEqual([...Array.from({ length: 5 }, () => [false, 0]), [true, 5], [true, 5]]);
    again.dispose();
    // the settings say from which size on
    const { scenery } = PHYSICS;
    const { smallestRock } = scenery;
    try {
      scenery.smallestRock = 0.5;
      const large = new RockColliders(physics, { near: (_x, _z, _reach, size) => rocks.filter((r) => r.size >= size), corners: () => null });
      for (let k = 0; k < 30; k++) large.update(0, 0);
      physics.step();
      const wanted = rocks.filter((r) => r.size >= 0.5).length;
      expect(physics.world.bodies.len()).toBe(wanted);
      expect(wanted).toBeGreaterThan(5);
      expect(wanted).toBeLessThan(rocks.length);
    } finally { scenery.smallestRock = smallestRock; }
    physics.dispose();
  });
});
