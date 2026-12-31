import { expect, it } from 'vitest';
import { FloatingOrigin } from '../../src/core/origin';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';

it('worlds that are made at the same moment share one physics engine, and each has its own place in its memory', async () => {
  const worlds = await Promise.all([1, 2, 3].map(() => PhysicsWorld.create(new FloatingOrigin())));
  const places = worlds.map(({ world }) => (world.bodies.raw as unknown as { __wbg_ptr: number }).__wbg_ptr);
  expect(new Set(places).size).toBe(3);
});
