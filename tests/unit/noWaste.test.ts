/** What is asked thousands of times in a frame must not make an object every time. How much is thrown away in the browser counts tests/e2e/budget.mjs. */
import RAPIER from '@dimforge/rapier3d-compat';
import { expect, it, vi } from 'vitest';
import { hypot, random } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { MapSection, type TileData } from '../../src/map/MapSection';
import type { RoadLocation } from '../../src/map/RoadPath';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { loadRoad } from './helpers';

it('the length of a line is the same as that of the browser, to the last bit', () => {
  const dice = random(5);
  const any = () => (dice() - 0.5) * 10 ** (dice() * 14 - 7);
  for (let k = 0; k < 100_000; k++) {
    const [a, b] = [any(), any()];
    if (hypot(a, b) !== Math.hypot(a, b)) expect.unreachable(`${a} and ${b}`);
  }
  expect([hypot(0, 0), hypot(0, -3), hypot(4, 0), hypot(3, -4)]).toEqual([0, 3, 4, 5]);
});

it('whoever asks where he is on a road may give the object for the answer', async () => {
  const road = await loadRoad();
  const { x, z } = road.offset(5000, 3);
  const mine: RoadLocation = { s: 0, d: 0, distance: 0 };
  expect(road.locate(x, z, 30, mine)).toBe(mine);
  expect(mine).toEqual(road.locate(x, z, 30));
  expect(mine.d).toBeCloseTo(3, 2);
  expect(road.locate(x, z)).not.toBe(road.locate(x, z));
});

it('the map remembers the finest tile that was asked for, until that is dropped', () => {
  const tile = (level: number, size: number): TileData => ({ key: `${level}/0/0`, level, i: 0, j: 0, x0: 0, z0: 0, size }) as TileData;
  const [fine, coarse] = [tile(0, 128), tile(1, 256)];
  const tiles = new Map([[fine.key, fine], [coarse.key, coarse]]);
  const section = Object.assign(Object.create(MapSection.prototype) as object, { manifest: { terrain: { cells: 128, levels: 2 } }, events: { emit: () => {} }, tiles, last: null }) as unknown as MapSection;
  const looks = vi.spyOn(tiles, 'get');
  expect(section.finestTile(5, 5)).toBe(fine);
  expect(section.finestTile(127, 0)).toBe(fine);
  expect(looks).toHaveBeenCalledTimes(1);
  expect(section.finestTile(5, 5, 1)).toBe(coarse);
  expect(section.finestTile(128, 0)).toBe(coarse);
  expect(section.finestTile(300, 0)).toBeUndefined();
  section.finestTile(5, 5);
  (section as unknown as { dropPack: (p: object) => void }).dropPack({ tiles: [fine.key] });
  expect(section.finestTile(5, 5)).toBe(coarse);
  tiles.set(fine.key, fine);
  expect(section.finestTile(5, 5)).toBe(fine);
});

it('the physics engine uses one object again for all answers of a kind, and tells the same', async () => {
  const { world } = await PhysicsWorld.create(new FloatingOrigin());
  const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(5, 1, 5));
  const balls = [0, 1, 2].map((k) => world.createCollider(RAPIER.ColliderDesc.ball(1), world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(3 * k - 3, 1.9 + 0.02 * k, 0))));
  world.step();
  const faces = new Set<object>();
  const deep: number[] = [];
  for (const ball of balls) world.contactPair(ball, floor, (face) => { faces.add(face.raw); deep.push(face.contactDist(0)); });
  expect(faces.size).toBe(1);
  deep.forEach((v, k) => expect(v).toBeCloseTo(-0.1 + 0.02 * k, 2));
});

it('the game knows all bodies and shapes that the engine has, though it does not look for them after every step', async () => {
  const physics = await PhysicsWorld.create(new FloatingOrigin());
  const { world } = physics;
  const known = () => [world.bodies.getAll().map(({ handle }) => handle).sort(), world.colliders.getAll().map(({ handle }) => handle).sort()];
  const there = () => {
    const [bodies, shapes]: [number[], number[]] = [[], []];
    world.bodies.raw.forEachRigidBodyHandle((handle: number) => { bodies.push(handle); });
    world.colliders.raw.forEachColliderHandle((handle: number) => { shapes.push(handle); });
    return [bodies.sort(), shapes.sort()];
  };
  const bodies = Array.from({ length: 6 }, (_, k) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(4 * k, 0, 0));
    for (let n = 0; n <= k % 3; n++) world.createCollider(RAPIER.ColliderDesc.ball(1), body);
    return body;
  });
  physics.step();
  expect(known()).toEqual(there());
  expect(known().map(({ length }) => length)).toEqual([6, 12]);
  physics.removeAtNextStep(bodies[2]!);
  physics.removeAtNextStep(bodies[3]!);
  world.removeCollider(bodies[4]!.collider(1), true);
  physics.step();
  world.createCollider(RAPIER.ColliderDesc.ball(1), bodies[0]);
  physics.step();
  expect(known()).toEqual(there());
  expect(known().map(({ length }) => length)).toEqual([4, 12 - 3 - 1 - 1 + 1]);
});
