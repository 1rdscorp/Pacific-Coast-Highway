/** A 4x4 that crawls over rocks sways all the time. What its driver sees shall not: seat, hood and the view from behind keep a calm horizon, and lean with the vehicle only when that goes on leaning. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig, type CameraMode } from '../../src/cameras/CameraRig';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import { Controls } from '../../src/input/Controls';
import type { Input } from '../../src/input/Input';
import type { Ground } from '../../src/map/Ground';
import type { Vehicle } from '../../src/vehicles/Vehicle';

const DEGREES = 180 / Math.PI;
const DT = 1 / 60;
const V = THREE.Vector3;
const at = ([x, y, z]: readonly number[]): THREE.Vector3 => new V(x, y, z);
type Pose = { pitch: number; roll: number; yaw: number; up: number };
/** Like the SUV on the difficult trail (measured there): it sways by some degrees in a second or two, and every stone adds a small, quick blow. Degrees and metres. */
const rocks = (t: number): Pose => ({
  pitch: 5 * Math.sin(2.6 * t) + 0.5 * Math.sin(19 * t), roll: 6 * Math.sin(2.1 * t + 1) + 0.6 * Math.sin(17 * t), yaw: Math.sin(1.7 * t) + 0.15 * Math.sin(21 * t), up: 0.05 * Math.sin(3 * t) + 0.006 * Math.sin(23 * t),
});

/** What one sees in one of the views while the vehicle moves like that at this speed: how fast the picture turns at most, and how much faster from one frame to the next, degrees per second. */
function seen(mode: CameraMode, offroad: boolean, pose: (t: number) => Pose, speed = 1.2, seconds = 12) {
  const { views } = PHYSICS.suv;
  const object = new THREE.Object3D();
  const still = { x: 0, y: 0, z: 0 };
  const vehicle = {
    object, speed, dash: offroad ? { offroad: {} } : {}, cockpit: null, bodies: [{ object, rigid: { linvel: () => still, angvel: () => still }, width: 1.9, height: 1.8, length: 4.9, middle: new V(), restHeight: 0.7 }],
    views: { driver: at(views.driver), hood: at(views.hood), back: { at: new V(0, 0.8, 0), turn: 3, down: 0 }, chaseTarget: at(views.chase.aim), chaseDistance: views.chase.behind, chaseHeight: views.chase.above },
  } as unknown as Vehicle;
  const input = { look: { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 }, controls: new Controls(null), driving: true, flying: false } as unknown as Input;
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const rig = new CameraRig(camera, input, new FloatingOrigin(), { height: () => -100 } as unknown as Ground);
  rig.mode = mode;
  rig.snap();
  const before = new THREE.Quaternion();
  const rate = new V();
  const last = new V();
  let [turns, jerks] = [0, 0];
  const frames = seconds / DT;
  for (let k = 0; k < frames; k++) {
    const { pitch, roll, yaw, up } = pose(k * DT);
    object.position.set(0, 0.7 + up, k * DT * speed);
    object.quaternion.setFromEuler(new THREE.Euler(-pitch / DEGREES, yaw / DEGREES, roll / DEGREES, 'YXZ'));
    rig.update(DT, vehicle);
    const d = before.clone().invert().multiply(camera.quaternion);
    rate.set(d.x, d.y, d.z).multiplyScalar((2 * Math.sign(d.w) * DEGREES) / DT);
    if (k > 90) {
      turns = Math.max(turns, rate.length());
      jerks = Math.max(jerks, rate.distanceTo(last));
    }
    last.copy(rate);
    before.copy(camera.quaternion);
  }
  return { turns, jerks, leans: Math.asin(new V(-1, 0, 0).applyQuaternion(camera.quaternion).y) * DEGREES, looks: Math.asin(camera.getWorldDirection(new V()).y) * DEGREES };
}

describe('on rocks', () => {
  it.each(['seat', 'hood'] as const)('%s: the picture turns much more slowly than the vehicle, and no stone jerks it', (mode) => {
    const body = seen('hood', false, rocks); // in a car this view is fixed to the bodywork
    const view = seen(mode, true, rocks);
    expect(body.turns).toBeGreaterThan(20);
    expect(view.turns / body.turns).toBeLessThan(0.65);
    expect(view.jerks / body.jerks).toBeLessThan(0.6);
    expect(view.turns, 'calmer than in the seat of a car, which is made for the highway').toBeLessThan(0.8 * seen('seat', false, rocks).turns);
  });

  it('from behind it is calmer still, and calmer than with a car', () => {
    const [car, four] = [seen('chase', false, rocks), seen('chase', true, rocks)];
    expect(four.turns).toBeLessThan(6);
    expect(four.turns / car.turns).toBeLessThan(0.55);
    expect(four.jerks / car.jerks).toBeLessThan(0.5);
  });

  it('whoever goes on leaning sees that: on a side slope the picture leans with the vehicle, and on a steep hill it looks up', () => {
    const slope = (pitch: number, roll: number) => (t: number): Pose => ({ pitch: Math.min(1, t / 2) * pitch, roll: Math.min(1, t / 2) * roll, yaw: 0, up: 0 });
    for (const mode of ['seat', 'hood'] as const) {
      const level = seen(mode, true, slope(0, 0)).looks;
      expect(seen(mode, true, slope(0, 18)).leans, mode).toBeCloseTo(18, 0);
      expect(seen(mode, true, slope(20, 0)).looks - level, mode).toBeCloseTo(20, 0);
    }
  });

  it('on the highway the view from behind follows a 4x4 as closely as a car', () => {
    const bend = (t: number): Pose => ({ pitch: Math.sin(t), roll: 2 * Math.sin(0.7 * t), yaw: 12 * Math.sin(0.5 * t), up: 0.02 * Math.sin(2 * t) });
    const [car, four] = [seen('chase', false, bend, 22), seen('chase', true, bend, 22)];
    expect(four).toEqual(car);
  });
});
