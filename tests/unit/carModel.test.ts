import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import type { Ground } from '../../src/map/Ground';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { CarModel, plainCar } from '../../src/vehicles/CarModel';
import { whatIsWrong } from '../../src/vehicles/checkModel';
import { createSedan, sedanPlan } from '../../src/vehicles/Sedan';
import { REAL } from '../../tools/car/TestTrack';

const { wheelbase, track, wheels: { radius: wheelRadius }, weightOnFront, centerOfMassHeight } = PHYSICS.sedan;
/** Name and place in the model, whose origin is half way between the axles. */
const WHEELS: [string, number, number][] = [
  ['wheel_fl', track.front / 2, wheelbase / 2], ['wheel_fr', -track.front / 2, wheelbase / 2],
  ['wheel_rl', track.rear / 2, -wheelbase / 2], ['wheel_rr', -track.rear / 2, -wheelbase / 2],
];
/** The centre of mass is this far ahead of that. */
const AHEAD = wheelbase * (weightOnFront - 0.5);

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
      const car = await createSedan(physics, {
        scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground, models: { get: async () => model, complain: () => {} } as unknown as ModelLibrary,
      });
      car.place(0, 0, 0, Math.PI);
      car.present(1);
      car.object.updateMatrixWorld(true);
      for (const [id, x, z] of WHEELS) {
        const wheel = car.object.getObjectByName(id)!;
        const middle = car.object.worldToLocal(new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3()));
        expect(Math.hypot(middle.x - x, middle.z + AHEAD - z), `${id}, ${name}`).toBeLessThan(0.01);
        expect(Math.abs(middle.y + centerOfMassHeight - wheelRadius), `${id}, ${name}`).toBeLessThan(0.25); // the springs hang free here
        const outside = new THREE.Vector3(1, 0, 0).transformDirection(wheel.matrixWorld);
        const turned = name.startsWith('right') && x < 0 ? -1 : 1;
        expect(outside.dot(new THREE.Vector3(turned, 0, 0).transformDirection(car.object.matrixWorld)), `${id} faces the right way, ${name}`).toBeGreaterThan(0.99);
      }
      car.dispose();
    }
  });

  it('turns the steering wheel, moves the calipers without rolling them, and lights its lamps', async () => {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const model = new THREE.Group();
    const lamp = (name: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ name, color: 0x880000 }));
      model.add(m);
      return m.material;
    };
    const [brakes, reversing] = [lamp('brakelight'), lamp('reverselight')];
    for (const [id, x, z] of WHEELS) {
      for (const part of [id, id.replace('wheel', 'caliper')]) {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.2, 24).rotateZ(Math.PI / 2));
        mesh.name = part;
        mesh.position.set(x, wheelRadius, z);
        model.add(mesh);
      }
    }
    const column = new THREE.Object3D();
    column.name = 'steering_wheel';
    column.rotation.x = -0.4; // tilted towards the driver
    model.add(column);
    const flat = { sample: () => ({ height: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', onRoad: true, bridge: false, s: null, d: null }) } as unknown as Ground;
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0).setDensity(0).setCollisionGroups(COLLIDES.ground),
      physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
    physics.step();
    const car = await createSedan(physics, { scene: new THREE.Scene(), origin, ground: flat, models: { get: async () => model, complain: () => {} } as unknown as ModelLibrary });
    const run = (seconds: number, input: Partial<DriveInput>) => {
      for (let k = 0; k < seconds * 120; k++) {
        car.tick(physics.dt, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...input });
        physics.step();
        car.afterStep();
      }
      car.present(1);
      car.object.updateMatrixWorld(true);
    };
    const turned = (name: string, axis: THREE.Vector3) => {
      const o = car.object.getObjectByName(name)!;
      return axis.clone().transformDirection(o.matrixWorld).transformDirection(car.object.matrixWorld.clone().invert());
    };
    car.place(0, 0, 0, Math.PI);
    run(0.06, { steer: 1 });
    // seen by the driver, who looks along +z, a right turn is clockwise: the top of the wheel goes to the right, which is -x
    expect(turned('steering_wheel', new THREE.Vector3(0, 1, 0)).x).toBeLessThan(-0.2);
    expect(turned('steering_wheel', new THREE.Vector3(0, 1, 0)).x).toBeGreaterThan(-0.95);
    run(1.03, { throttle: 0.5, steer: 1 });
    expect(car.speed).toBeGreaterThan(1);
    const outside = new THREE.Vector3(1, 0, 0);
    for (const name of ['wheel_fl', 'caliper_fl']) expect(turned(name, outside).z, `${name} steers right`).toBeGreaterThan(0.2);
    expect(turned('wheel_rl', new THREE.Vector3(0, 1, 0)).y, 'the wheel rolls').toBeLessThan(0.99);
    expect(turned('caliper_rl', new THREE.Vector3(0, 1, 0)).y, 'the caliper does not').toBeGreaterThan(0.999);
    expect([brakes.emissiveIntensity > 2, reversing.emissiveIntensity > 2]).toEqual([false, false]);
    run(3, { brake: 1 });
    expect(brakes.emissiveIntensity).toBeGreaterThan(2);
    run(0.2, {});
    run(1, { brake: 1 }); // the brake lamps stay on for a moment
    expect(car.dash.selector).toBe('R');
    expect(reversing.emissiveIntensity).toBeGreaterThan(2);
    expect(brakes.emissiveIntensity).toBeLessThan(2);

    // auto-drive often brushes the pedal: that must not make them flicker
    car.place(0, 0, 0, Math.PI, 20);
    let changes = 0;
    let lit = false;
    for (let k = 0; k < 40; k++) {
      run(0.1, { ...REAL, brake: k % 2 ? 0.08 : 0 });
      if (brakes.emissiveIntensity > 2 !== lit) changes++;
      lit = brakes.emissiveIntensity > 2;
    }
    expect(changes).toBe(1);
    // in Park a touch of the brake lights them only for as long as it lasts
    car.place(0, 0, 0, Math.PI);
    run(0.2, {});
    run(0.15, { brake: 1 });
    expect(brakes.emissiveIntensity).toBeGreaterThan(2);
    run(1, {});
    expect(car.dash.selector).toBe('P');
    expect(brakes.emissiveIntensity).toBeLessThan(2);
    car.place(0, 0, 0, Math.PI, 4);
    run(3, { brake: 1 });
    run(0.5, { handbrake: true });
    run(1, {});
    expect(car.dash.selector).toBe('P');
    expect(brakes.emissiveIntensity).toBeLessThan(2);

    // in a hard landing the wheels stay in their arches
    const hub = car.object.getObjectByName('wheel_fl')!;
    const height = () => car.object.worldToLocal(hub.getWorldPosition(new THREE.Vector3())).y;
    car.place(0, 0, 0, Math.PI);
    run(0.5, {});
    const rest = height();
    const at = car.bodies[0]!.rigid.translation();
    car.bodies[0]!.rigid.setTranslation({ x: at.x, y: at.y + 1.5, z: at.z }, true);
    let [drawn, real] = [0, 0];
    for (let k = 0; k < 90; k++) {
      run(1 / 60, {});
      drawn = Math.max(drawn, height() - rest);
      real = Math.max(real, car.chassis.wheels[0]!.lift);
    }
    expect(real, 'the stop is hard at the end').toBeLessThan(0.14);
    expect(real).toBeGreaterThan(0.1);
    expect(drawn, 'drawn').toBeLessThan(0.105);
  });
});

describe('a mistake in a car model', () => {
  const { size, groundClearance, bodyAhead, wheels, track, wheelbase } = PHYSICS.sedan;
  const places = WHEELS.map(([, x, z]) => ({ x, z, radius: wheels.radius }));
  /** A car that fits, with a body as the guide asks for. */
  const good = () => {
    const car = plainCar(size, groundClearance, bodyAhead, places);
    car.children[0]!.name = 'body';
    for (const [name, x] of WHEELS) car.getObjectByName(name)!.position.x = x; // the plain car shows its wheels
    return car;
  };
  const wrong = (spoil: (car: THREE.Group) => void) => {
    const car = good();
    spoil(car);
    return whatIsWrong(car, sedanPlan());
  };

  it('is not found where there is none', () => {
    expect(places[0]).toEqual({ x: track.front / 2, z: wheelbase / 2, radius: wheels.radius });
    expect(sedanPlan().places).toEqual(places);
    expect(whatIsWrong(good(), sedanPlan())).toBeNull();
  });

  it('is named in words that help', () => {
    expect(wrong((car) => { car.getObjectByName('wheel_fr')!.name = 'wheel_fr.001'; })).toMatch(/no object called wheel_fr\./);
    expect(wrong((car) => { car.children[0]!.name = 'Cube'; })).toMatch(/no object called body\./);
    const long = size.length.toPrecision(2);
    expect(wrong((car) => car.scale.setScalar(0.01))).toContain(` ${long} cm long, but the settings say ${long} m.`);
    expect(wrong((car) => car.scale.setScalar(100))).toContain(` ${Math.round(size.length * 100)} m long`);
    expect(wrong((car) => { car.rotation.y = Math.PI / 2; })).toMatch(/[12]\.\d m long/);
    expect(wrong((car) => { car.rotation.y = Math.PI; })).toMatch(/faces backwards/);
    expect(wrong((car) => { car.scale.x = -1; })).toMatch(/Left and right are swapped/);
    expect(wrong((car) => { car.position.z = 1.2; })).toMatch(/origin of your car model is 1\.2 m off/);
    expect(wrong((car) => { car.getObjectByName('wheel_rl')!.position.z -= 0.25; })).toMatch(/wheel_rl is \d+ cm away.*wheelbase/);
    expect(wrong((car) => { car.position.y = -wheels.radius; })).toMatch(/33 cm too low.*Z = 0/); // the origin in the hubs, not on the ground
  });

  it('is shown to the player, and the car drives anyway', async () => {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const said: string[] = [];
    const car = await createSedan(physics, {
      scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground,
      models: { get: async () => new THREE.Group(), complain: (m: string) => said.push(m) } as unknown as ModelLibrary,
    });
    expect(said).toEqual([expect.stringMatching(/no object called body or wheel_fl or wheel_fr or wheel_rl or wheel_rr/)]);
    car.place(0, 0, 0, 0);
    car.present(1);
  });
});

describe('the cabin of a model', () => {
  /** A car with a fine cabin whose middle is 1 m above the road and 0.5 m behind the middle of the car, and a plain one. */
  const build = (...names: string[]) => {
    const model = new THREE.Group();
    const parts = Object.fromEntries(names.map((name) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 2), new THREE.MeshStandardMaterial());
      mesh.position.set(0, 1, -0.5);
      mesh.name = name;
      return [name, model.add(mesh) && mesh];
    }));
    model.position.set(100, 20, -300);
    model.rotation.y = 1;
    model.updateMatrixWorld(true);
    return { model, parts, car: new CarModel(model, [], 0) };
  };
  /** A place in the scene, so far behind the middle of the cabin. */
  const behind = (model: THREE.Object3D, far: number) => model.localToWorld(new THREE.Vector3(0, 1, -0.5 - far));

  it('is drawn finely only for an eye near by; from further away the plain one takes its place', () => {
    const { model, parts: { cabin, cabin_far: plain }, car } = build('body', 'cabin', 'cabin_far');
    const shown = () => [cabin!.visible, plain!.visible];
    expect(shown(), 'before anybody has looked').toEqual([false, true]);
    // between the two distances it stays as it was, or it would flicker
    for (const [far, near] of [[8, false], [4.8, false], [4.2, true], [4.8, true], [5.2, false], [4.8, false], [0.5, true]] as const) {
      car.seenFrom(behind(model, far), false);
      expect(shown(), `from ${far} m`).toEqual([near, !near]);
    }
    car.seenFrom(behind(model, 8), false);
    car.seenFrom(behind(model, 8), true);
    expect(shown(), 'from the seat and over the hood it always counts as near').toEqual([true, false]);
  });

  it('casts no shadow of its own on the road, and nothing is wrong when one of the two is missing', () => {
    const { parts } = build('body', 'cabin', 'cabin_far');
    expect([parts.body!.castShadow, parts.cabin!.castShadow, parts.cabin_far!.castShadow]).toEqual([true, false, true]);
    const fine = build('body', 'cabin');
    fine.car.seenFrom(behind(fine.model, 2), false);
    expect(fine.parts.cabin!.visible).toBe(true);
    const plain = build('body', 'cabin_far');
    plain.car.seenFrom(behind(plain.model, 2), true);
    expect(plain.parts.cabin_far!.visible).toBe(true);
  });
});
