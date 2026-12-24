import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { Ground } from '../../src/map/Ground';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { createTestCar } from '../../src/vehicles/TestCar';

const { axleFront, axleRear, halfTrack, wheelRadius } = PHYSICS.testCar;
const WHEELS: [string, number, number][] = [
  ['wheel_fl', halfTrack, axleFront], ['wheel_fr', -halfTrack, axleFront], ['wheel_rl', halfTrack, -axleRear], ['wheel_rr', -halfTrack, -axleRear],
];

/** Ways to put a wheel in its place in Blender. The finished cars look the same. */
const WAYS: Record<string, (wheel: THREE.Mesh, x: number, z: number, car: THREE.Group) => void> = {
  'as the guide says': (wheel, x, z, car) => {
    wheel.position.set(x, wheelRadius, z);
    car.add(wheel);
  },
  'wheels under an empty in the middle of the car': (wheel, x, z, car) => {
    const empty = car.children[0] ?? car.add(new THREE.Object3D()).children[0]!;
    empty.position.set(0, 0.6, 0);
    wheel.position.set(x, wheelRadius - 0.6, z);
    empty.add(wheel);
  },
  'right wheels are the left ones turned round': (wheel, x, z, car) => {
    wheel.position.set(x, wheelRadius, z);
    wheel.rotation.y = x < 0 ? Math.PI : 0;
    car.add(wheel);
  },
  'every origin on the ground in the middle of the car': (wheel, x, z, car) => {
    wheel.geometry.translate(x, wheelRadius, z);
    car.add(wheel);
  },
};

describe('a car model', () => {
  it('gets its wheels in the right place, whichever way it was put together', async () => {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    for (const [name, put] of Object.entries(WAYS)) {
      const model = new THREE.Group();
      for (const [id, x, z] of WHEELS) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.2, 24).rotateZ(Math.PI / 2));
        wheel.name = id;
        put(wheel, x, z, model);
      }
      const car = await createTestCar(physics, {
        scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground, models: { get: async () => model } as unknown as ModelLibrary,
      });
      car.place(0, 0, 0, Math.PI);
      car.present(1, 10);
      car.object.updateMatrixWorld(true);
      for (const [id, x, z] of WHEELS) {
        const wheel = car.object.getObjectByName(id)!;
        const middle = car.object.worldToLocal(new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3()));
        expect(Math.hypot(middle.x - x, middle.z - z), `${id}, ${name}`).toBeLessThan(0.01);
        expect(Math.abs(middle.y + PHYSICS.testCar.centreOfMassHeight - wheelRadius), `${id}, ${name}`).toBeLessThan(0.25); // the springs hang free here
        const outside = new THREE.Vector3(1, 0, 0).transformDirection(wheel.matrixWorld);
        const turned = name.startsWith('right') && x < 0 ? -1 : 1;
        expect(outside.dot(new THREE.Vector3(turned, 0, 0).transformDirection(car.object.matrixWorld)), `${id} faces the right way, ${name}`).toBeGreaterThan(0.99);
      }
      car.dispose();
    }
  });
});
