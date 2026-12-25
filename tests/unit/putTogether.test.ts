/** Something about a model that somebody has made may be more than the game can cope with. Then there is a plain vehicle, and nothing is left of the first try. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { Ground } from '../../src/map/Ground';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { VEHICLES } from '../../src/vehicles/catalog';
import { plainCar } from '../../src/vehicles/CarModel';
import { plainTractor, plainTrailer } from '../../src/vehicles/plainTruck';
import { sedanPlan } from '../../src/vehicles/Sedan';

const { size, groundClearance, bodyAhead } = PHYSICS.sedan;
const SHAPES: Record<string, () => THREE.Group> = {
  sedan: () => plainCar(size, groundClearance, bodyAhead, sedanPlan().places), tractor: plainTractor, trailer: plainTrailer,
};
/** Nobody can put this on anything. */
const odd = () => Object.defineProperty(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)), 'castShadow', { set() { throw new Error('how odd'); } });

describe('a vehicle', () => {
  it.each([['car', 'sedan'], ['truck-full', 'tractor'], ['truck-full', 'trailer']] as const)('that cannot be put together with the models of its maker is a plain one: %s, %s', async (id, spoiled) => {
    const { create, models: ids } = VEHICLES.find((v) => v.id === id)!;
    const physics = await PhysicsWorld.create(new FloatingOrigin());
    const scene = new THREE.Scene();
    const other = scene.add(new THREE.Group()).children[0];
    const refused: unknown[] = [];
    const vehicle = await create(physics, {
      scene, origin: new FloatingOrigin(), ground: { sample: () => null } as unknown as Ground,
      models: {
        get: async (name: string) => {
          const model = SHAPES[name]!();
          if (name === spoiled) model.add(odd());
          return model;
        },
        complain: () => {},
        refuse: (names: string[], why: unknown) => refused.push(names, why),
      } as unknown as ModelLibrary,
    });
    expect(refused).toEqual([ids, new Error('how odd')]);
    expect(scene.children).toEqual([other, ...vehicle.bodies.map(({ object }) => object)]);
    expect(physics.world.bodies.len()).toBe(vehicle.bodies.length);
    vehicle.place(0, 0, 0, 0);
    vehicle.present(1, 0);
    expect(vehicle.object.getObjectByName('wheel_fl')).toBeDefined();
  });
});
