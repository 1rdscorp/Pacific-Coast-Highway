import RAPIER from '@dimforge/rapier3d-compat';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { PHYSICS } from '../../src/config/physics';
import { WIPERS } from '../../src/config/wipers';
import { FloatingOrigin } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import type { Ground } from '../../src/map/Ground';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { CarModel, plainCar } from '../../src/vehicles/CarModel';
import { whatIsWrong } from '../../src/vehicles/checkModel';
import type { Wheel } from '../../src/vehicles/parts/Wheel';
import { createSedan, sedanPlan } from '../../src/vehicles/Sedan';
import { REAL } from '../../tools/car/TestTrack';
import { readModel } from './cabinModel';
import { readBytes } from './helpers';
import { Shapes } from './lookInside';
import { isPlaceholder } from './ownModel';
import { LONG_MS } from './physicsRig';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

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

  it('rolls and steers its wheels about their middle, wherever their origin is', () => {
    const middle = new THREE.Vector3(0.8, wheelRadius, 1.4);
    for (const origin of [middle, new THREE.Vector3(0.75, wheelRadius, 1.4), new THREE.Vector3(0.8, wheelRadius - 0.03, 1.4), new THREE.Vector3()]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.2, 24).rotateZ(Math.PI / 2).translate(...middle.clone().sub(origin).toArray()));
      wheel.name = 'wheel_fl';
      wheel.position.copy(origin);
      const model = new THREE.Group().add(wheel);
      const turned = { lift: 0, steer: 0.5, angle: 2, spin: 0, spec: { weight: 0, tyreSpring: 1 } } as unknown as Wheel;
      const car = new CarModel(model, [turned], 0);
      car.remember();
      car.pose(0, 1, 0);
      model.updateMatrixWorld(true);
      const hub = new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3());
      expect(hub.distanceTo(middle), origin.toArray().join()).toBeLessThan(0.03); // 5 cm out along the axle does not matter: it moves while the wheel steers
      expect(Math.abs(hub.y - middle.y), 'does not hop').toBeLessThan(0.001);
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
      car.bodies[0]!.lamps!.shine(1, 'off', false, 1);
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
    for (const [name] of WHEELS) expect(wrong((car) => { car.getObjectByName(name)!.name = 'Cylinder'; })).toMatch(new RegExp(`no object called ${name}\\. The game needs wheel_fl, `));
    const long = size.length.toPrecision(2);
    expect(wrong((car) => car.scale.setScalar(0.01))).toContain(` ${long} cm long, but the settings say ${long} m.`);
    expect(wrong((car) => car.scale.setScalar(100))).toContain(` ${Math.round(size.length * 100)} m long`);
    expect(wrong((car) => { car.rotation.y = Math.PI / 2; })).toMatch(/[12]\.\d m long/);
    expect(wrong((car) => { car.rotation.y = Math.PI; })).toMatch(/faces backwards/);
    expect(wrong((car) => { car.scale.x = -1; })).toMatch(/Left and right are swapped/);
    expect(wrong((car) => { car.position.z = 1.2; })).toMatch(/origin of your car model is 1\.2 m off/);
    expect(wrong((car) => { car.getObjectByName('wheel_rl')!.position.z -= 0.25; })).toMatch(/wheel_rl is 25 cm away .*belongs at X 0\.80, Y 1\.4[12] in Blender\. Move it there, or make wheelbase/);
    expect(wrong((car) => { car.position.y = -wheels.radius; })).toMatch(/33 cm too low.*Z = 0/); // the origin in the hubs, not on the ground
    expect(wrong((car) => { car.rotation.x = -Math.PI / 2; })).toBe('Your car model stands on end. Tick +Y Up when you export it.');
  });

  it('is shown to the player, and the car drives anyway', async () => {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const said: string[] = [];
    const car = await createSedan(physics, {
      scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground,
      models: { get: async () => new THREE.Group(), complain: (m: string) => said.push(m) } as unknown as ModelLibrary,
    });
    expect(said).toEqual([expect.stringMatching(/^The game cannot find the wheels of your car model\. It needs objects called wheel_fl, wheel_fr, wheel_rl and wheel_rr\./)]);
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
  /** A camera in the scene, so far behind the middle of the cabin. */
  const behind = (model: THREE.Object3D, far: number) => {
    const camera = new THREE.PerspectiveCamera();
    model.localToWorld(camera.position.set(0, 1, -0.5 - far));
    return camera;
  };

  it('is drawn finely only for an eye near by; from further away the plain one takes its place', () => {
    const { model, parts: { cabin, cabin_far: plain }, car } = build('body', 'cabin', 'cabin_far');
    const shown = () => [cabin!.visible, plain!.visible];
    expect(shown(), 'before anybody has looked').toEqual([false, true]);
    // between the two distances it stays as it was, or it would flicker
    for (const [far, near] of [[8, false], [4.8, false], [4.2, true], [4.8, true], [5.2, false], [4.8, false], [0.5, true]] as const) {
      car.seenFrom(behind(model, far), 'outside');
      expect(shown(), `from ${far} m`).toEqual([near, !near]);
    }
    car.seenFrom(behind(model, 8), 'outside');
    car.seenFrom(behind(model, 8), 'seat');
    expect(shown(), 'the seat always counts as near').toEqual([true, false]);
  });

  it('casts no shadow of its own on the road, and nothing is wrong when one of the two is missing', () => {
    const { parts } = build('body', 'cabin', 'cabin_far');
    expect([parts.body!.castShadow, parts.cabin!.castShadow, parts.cabin_far!.castShadow]).toEqual([true, false, true]);
    const fine = build('body', 'cabin');
    for (const far of [2, 8]) {
      fine.car.seenFrom(behind(fine.model, far), 'outside');
      expect(fine.parts.cabin!.visible, `from ${far} m, or the car would be empty`).toBe(true);
    }
    const plain = build('body', 'cabin_far');
    plain.car.seenFrom(behind(plain.model, 2), 'seat');
    expect(plain.parts.cabin_far!.visible).toBe(true);
  });

  it.each((['sedan', 'suv', 'open4x4', 'tractor'] as const).filter(isPlaceholder))('of the %s is drawn from the hood only while one looks back through a window, or into it where it is open', async (id) => {
    const { views } = PHYSICS[id === 'tractor' ? 'truck' : id];
    const open = id === 'open4x4';
    const model = await readModel(id);
    const [cabin, plain] = ['cabin', 'cabin_far'].map((name) => model.getObjectByName(name)!) as [THREE.Object3D, THREE.Object3D];
    const file = await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(readBytes(`${__dirname}/../../public/models/vehicles/${id}.glb`));
    const shapes = new Shapes(file.getRoot(), (name) => !/^(wheel|caliper|axle|spring|shock|arm|link)_|^cabin_far$/.test(name));
    const inside = new Set<string>();
    cabin.traverse((o) => { if (o.name) inside.add(o.name); });
    const car = new CarModel(model, [], 0, undefined, { eyes: views.driver, wipers: WIPERS.car, open });
    model.position.set(120, 30, -400);
    model.rotation.y = 2;
    model.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
    const [ray, turn] = [new THREE.Vector3(), new THREE.Quaternion()];
    let [ahead, back] = [0, 0];
    for (const yaw of [0, 0.3, 0.6, 0.9, 1.3, 1.7, 2.1, 2.6].flatMap((v) => [v, -v])) {
      for (const pitch of [-0.4, 0, 0.5]) {
        const eye = new THREE.Vector3(...(views.hood as [number, number, number]));
        turn.setFromEuler(new THREE.Euler(-pitch, Math.PI + yaw, 0, 'YXZ'));
        let seen = false;
        for (let k = 0; k < 24 * 14 && !seen; k++) {
          const [x, y] = [((k % 24) + 0.5) / 12 - 1, (Math.floor(k / 24) + 0.5) / 7 - 1];
          ray.set(x * Math.tan(Math.PI / 6) * camera.aspect, y * Math.tan(Math.PI / 6), -1).normalize().applyQuaternion(turn);
          const hits = shapes.through(eye, ray, 6);
          const first = hits.findIndex(({ material }) => material !== 'glass');
          seen = (first > 0 || (open && !first)) && inside.has(hits[first]!.object); // through glass
        }
        camera.position.copy(model.localToWorld(eye));
        camera.quaternion.copy(model.quaternion).multiply(turn);
        camera.updateMatrixWorld(true);
        car.seenFrom(camera, 'hood');
        const name = `${yaw} to the left and ${pitch} down`;
        if (seen) expect(cabin.visible, name).toBe(true);
        // a cabin that is open begins right behind the camera, and the box around it is soon in the picture
        if (open ? !yaw && !pitch : Math.abs(yaw) < 0.4) expect(cabin.visible, name).toBe(false);
        expect(plain.visible, 'the plain one never').toBe(false);
        if (seen) back++;
        else if (!cabin.visible) ahead++;
      }
    }
    expect(back, 'ways to look in').toBeGreaterThan(4);
    expect(ahead, 'ways to look somewhere else').toBeGreaterThan(open ? 2 : 20);
    // from the hood straight to a place between the two distances
    model.localToWorld(camera.position.set(0, 1, -4.7));
    car.seenFrom(camera, 'outside');
    expect(cabin.visible).toBe(!plain.visible);
  }, LONG_MS);
});
