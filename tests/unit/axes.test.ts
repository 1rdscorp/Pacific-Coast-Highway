/** Where steering wheels and needles turn, whatever has been done to them in Blender. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { axisOfNeedle, axisOfWheel, hasAxle, type Axis } from '../../src/vehicles/axes';
import { CAR_IDS } from '../../src/vehicles/carIds';
import { Turning } from '../../src/vehicles/Turning';
import { readBytes } from './helpers';
import { isPlaceholder } from './ownModel';

const MIDDLE = new THREE.Vector3(0.37, 0.92, 0.38);
/** Radians by which the steering wheel and the dials lean back. */
const LEAN = 0.4;
/** Square to them and away from the driver. */
const AWAY = new THREE.Vector3(0, -Math.sin(LEAN), Math.cos(LEAN));

/** Applies what an object has of its own to its shape, as Ctrl+A does. */
function apply(o: THREE.Mesh, { location = false } = {}): void {
  o.updateMatrix();
  const { x, y, z } = o.position;
  o.geometry.applyMatrix4(o.matrix);
  if (!location) o.geometry.translate(-x, -y, -z);
  o.rotation.set(0, 0, 0);
  o.scale.set(1, 1, 1);
  if (location) o.position.set(0, 0, 0);
}
/** A steering wheel, flat at the bottom, with spokes at 3, 6 and 9 o'clock, a pad that stands out towards the driver, and a piece of its column. */
function steeringWheel(): THREE.Mesh {
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.015, 10, 48));
  const rim = wheel.geometry.getAttribute('position');
  for (let k = 0; k < rim.count; k++) if (rim.getY(k) < -0.14) rim.setY(k, -0.14 + 0.2 * (rim.getY(k) + 0.14));
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05, 20, 20, 20).translate(0, -0.03, -0.03));
  const spokes = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.01));
  const down = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.01).translate(0, -0.07, 0));
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 24, 60).rotateX(Math.PI / 2).translate(0, 0, 0.06));
  wheel.add(pad, spokes, down, column);
  wheel.name = 'steering_wheel';
  wheel.position.copy(MIDDLE);
  wheel.rotation.x = LEAN;
  return wheel;
}
/** A flat needle, 5 cm from its axle to its tip, that points to the left at the beginning of its scale. */
function needle(shape: THREE.BufferGeometry = new THREE.BoxGeometry(0.004, 0.06, 0.001)): THREE.Mesh {
  const o = new THREE.Mesh(shape.translate(0, 0.02, 0));
  o.name = 'needle_speed';
  o.position.copy(MIDDLE);
  o.quaternion.setFromEuler(new THREE.Euler(LEAN, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -2));
  return o;
}
/** Hangs the part where it belongs, on something that is turned and larger than it should be. */
function hung(part: THREE.Object3D): { model: THREE.Group; part: THREE.Object3D } {
  const model = new THREE.Group();
  const cabin = new THREE.Group();
  cabin.position.set(0.1, 0.5, -0.3);
  cabin.rotation.set(0.3, 1.2, -0.7);
  cabin.scale.setScalar(2.5);
  model.position.set(30, 4, -70);
  model.rotation.y = 2;
  model.add(cabin, part);
  model.updateMatrixWorld(true);
  cabin.attach(part);
  return { model, part };
}
/** Where all corners of a part are in the frame of the model. */
function corners(part: THREE.Object3D, model: THREE.Object3D): THREE.Vector3[] {
  const list: THREE.Vector3[] = [];
  model.updateMatrixWorld(true);
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = o.geometry.getAttribute('position');
    for (let k = 0; k < at.count; k++) list.push(model.worldToLocal(o.localToWorld(new THREE.Vector3().fromBufferAttribute(at, k))));
  });
  return list;
}

const WAYS: Record<string, (part: THREE.Mesh) => void> = {
  'with its own Y axis in Blender along the axis': () => {},
  'laid flat, turned upright, and nothing applied': (part) => {
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    for (const o of [part, ...part.children] as THREE.Mesh[]) o.geometry.applyQuaternion(flat);
    part.quaternion.multiply(flat.invert());
  },
  'with rotation and scale applied': (part) => {
    for (const child of [...part.children] as THREE.Mesh[]) child.quaternion.copy(part.quaternion);
    apply(part);
  },
  'seen from behind': (part) => { // its own axis leads towards the driver
    const round = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    for (const o of [part, ...part.children] as THREE.Mesh[]) o.geometry.applyQuaternion(round);
    part.quaternion.multiply(round.invert());
  },
};

describe('a steering wheel', () => {
  /** Turns it by a third to the right and compares all its corners with where they belong. */
  const expectRound = (wheel: THREE.Mesh, what: string) => {
    const { model, part } = hung(wheel);
    const before = corners(part, model);
    new Turning(part, axisOfWheel(part, model)).turn((2 * Math.PI) / 3);
    corners(part, model).forEach((p, k) => {
      const wanted = before[k]!.clone().sub(MIDDLE).applyAxisAngle(AWAY, (2 * Math.PI) / 3).add(MIDDLE);
      expect(p.distanceTo(wanted), what).toBeLessThan(0.002);
    });
  };

  it('turns about the middle of its rim, however it was made', () => {
    for (const [what, make] of Object.entries(WAYS)) {
      const wheel = steeringWheel();
      make(wheel);
      expectRound(wheel, what);
    }
  });

  it('does so wherever its origin is', () => {
    const middle = new THREE.Vector3(0, -0.018, 0.02); // Set Origin, Origin to Geometry: between all corners of rim, pad and column
    const wheel = steeringWheel();
    wheel.geometry.translate(-middle.x, -middle.y, -middle.z);
    for (const child of wheel.children) child.position.sub(middle);
    wheel.position.add(middle.applyQuaternion(wheel.quaternion));
    expectRound(wheel, 'between all its corners');
    const applied = steeringWheel();
    for (const child of applied.children as THREE.Mesh[]) {
      child.quaternion.copy(applied.quaternion);
      child.position.copy(applied.position);
    }
    apply(applied, { location: true });
    expectRound(applied, 'on the ground in the middle of the car');
  });

  it('is left alone if it is not one', () => {
    const { model, part } = hung(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.2).rotateX(0.5).translate(0.1, 0, 0)));
    const { at, along } = axisOfWheel(part, model);
    expect(at.distanceTo(part.position)).toBe(0);
    expect(Math.abs(along.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(part.quaternion)))).toBeCloseTo(1, 5);
    const nothing = hung(new THREE.Object3D());
    expect(axisOfWheel(nothing.part, nothing.model).along.length()).toBeCloseTo(1, 5);
  });
});

describe('a needle', () => {
  it('turns clockwise on its dial, however it was made', () => {
    for (const [what, make] of Object.entries(WAYS)) {
      const o = needle();
      make(o);
      const { model, part } = hung(o);
      const before = corners(part, model);
      new Turning(part, axisOfNeedle(part, model)).turn(1);
      corners(part, model).forEach((p, k) => {
        expect(p.distanceTo(before[k]!.clone().sub(MIDDLE).applyAxisAngle(AWAY, 1).add(MIDDLE)), what).toBeLessThan(1e-5);
      });
    }
  });

  it('that is not flat turns about its own Y axis in Blender', () => {
    const { model, part } = hung(needle(new THREE.ConeGeometry(0.003, 0.06, 12)));
    const { along } = axisOfNeedle(part, model);
    expect(along.transformDirection(part.parent!.matrixWorld).transformDirection(model.matrixWorld.clone().invert()).dot(AWAY)).toBeCloseTo(1, 5);
  });

  it('has its axle on it and nearer to one end, or it cannot turn', () => {
    const at = (from: number, aside = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.001).translate(aside, 0.025 + from, 0.01));
      new THREE.Group().add(o);
      return hasAxle(o);
    };
    expect([0, -0.01, -0.04, 0.008].map((from) => at(from))).toEqual([true, true, true, true]);
    expect([-0.025, 0.04, -0.1, 1].map((from) => at(from))).toEqual([false, false, false, false]);
    expect(at(0, 0.03), 'beside it').toBe(false);
  });
});

const placeholders = [...CAR_IDS, 'tractor'].filter(isPlaceholder);
describe.runIf(placeholders.length)('the vehicles that come with the game', () => {
  const models: Record<string, THREE.Object3D> = {};
  beforeAll(async () => {
    vi.stubGlobal('self', globalThis);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const name of placeholders) {
      models[name] = (await new GLTFLoader().parseAsync(readBytes(`${__dirname}/../../public/models/vehicles/${name}.glb`).slice().buffer, '')).scene;
      models[name].updateMatrixWorld(true);
    }
  });

  it('keep the axes that they were made with, which are exact', () => {
    let tried = 0;
    for (const model of Object.values(models)) {
      const own = (part: THREE.Object3D): Axis => ({ at: part.position, along: new THREE.Vector3(0, 0, 1).applyQuaternion(part.quaternion) });
      model.traverse((part) => {
        if (part.name !== 'steering_wheel' && !part.name.startsWith('needle_')) return;
        const { at, along } = part.name === 'steering_wheel' ? axisOfWheel(part, model) : axisOfNeedle(part, model);
        expect([...at.toArray(), ...along.toArray()], part.name).toEqual([...own(part).at.toArray(), ...own(part).along.toArray()]);
        if (part.name !== 'steering_wheel') expect(hasAxle(part), part.name).toBe(true);
        tried++;
      });
    }
    expect(tried).toBeGreaterThan(2);
  });
});
