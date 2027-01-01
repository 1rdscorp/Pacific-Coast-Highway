/** Places on a vehicle that rain falls on: hood, roof, trunk, the top of a trailer. */
import * as THREE from 'three';
import { random } from '../core/math';
import { isInside } from './cabinLight';
import { facing } from './faces';

/** What faces up at least so much is a top side, if it is not in the lowest part of the vehicle, where it is a ledge of the bumper or the floor. */
const UP = 0.55;
const LOWEST = 0.35;
/** A place counts if nothing on the vehicle lies higher than it by more than so much, metres, within a square of this size. */
const COVERED = 0.03;
const SQUARE = 0.12;
/** Wheels turn, wipers move, people lean, and what is in the cabin is under the roof. */
const NEVER = /^((wheel|caliper|wiper|needle)_|(wipers|underpinnings|steering_wheel|driver|cabin(_far)?)$)/;

/** So many places spread evenly over the top sides, as x, y, z in the frame of `object`. Fewer, or none, if there is no such side. */
export function topSide(object: THREE.Object3D, count: number): Float32Array {
  object.updateWorldMatrix(true, true);
  const into = new THREE.Matrix4().copy(object.matrixWorld).invert();
  const tops: { corners: THREE.Vector3[]; area: number }[] = [];
  const highest = new Map<string, number>();
  const square = (x: number, z: number) => `${Math.floor(x / SQUARE)} ${Math.floor(z / SQUARE)}`;
  let [low, high] = [Infinity, -Infinity];
  const visit = (part: THREE.Object3D): void => {
    if (NEVER.test(part.name)) return;
    if (part instanceof THREE.Mesh && !isInside(part.material as THREE.Material)) {
      const geometry = part.geometry as THREE.BufferGeometry;
      const [at, index] = [geometry.getAttribute('position'), geometry.getIndex()];
      const whole = new THREE.Matrix4().multiplyMatrices(into, part.matrixWorld);
      const front = Math.sign(whole.determinant()); // a mirrored part is turned inside out
      for (let k = 0; k + 2 < (index ?? at).count; k += 3) {
        const corners = [k, k + 1, k + 2].map((c) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(c) : c).applyMatrix4(whole));
        const way = facing(corners);
        const twice = way.length();
        for (const p of corners) [low, high] = [Math.min(low, p.y), Math.max(high, p.y)];
        if (way.y * front < UP * twice || !twice) continue;
        tops.push({ corners, area: twice / 2 });
        for (const p of corners) {
          const key = square(p.x, p.z);
          highest.set(key, Math.max(highest.get(key) ?? -Infinity, p.y));
        }
      }
    }
    part.children.forEach(visit);
  };
  visit(object);
  const all = tops.reduce((sum, { area }) => sum + area, 0);
  const dice = random(31);
  const places: number[] = [];
  let owed = 0;
  for (const { corners: [a, b, c], area } of tops) {
    owed += (3 * count * area) / all; // some lie under others, and are thrown away
    for (; owed >= 1; owed--) {
      const [s, t] = [Math.sqrt(dice()), dice()];
      const p = a!.clone().multiplyScalar(1 - s).addScaledVector(b!, s * (1 - t)).addScaledVector(c!, s * t);
      if (p.y > (highest.get(square(p.x, p.z)) ?? -Infinity) - COVERED && p.y > low + LOWEST * (high - low)) places.push(p.x, p.y, p.z);
    }
  }
  // the list is in the order of the model: every so-manieth one of it is anywhere on the vehicle
  const found = places.length / 3;
  const kept = Math.min(count, found);
  return Float32Array.from({ length: 3 * kept }, (_, k) => places[3 * Math.floor(((Math.floor(k / 3) + 0.5) * found) / kept) + (k % 3)]!);
}
