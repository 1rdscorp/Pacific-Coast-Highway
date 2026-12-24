/** Finds out whether a car model that somebody has made will work, and says in plain words what to change. */
import * as THREE from 'three';
import { WHEEL_NAMES } from './CarModel';

/** Where the physics has a wheel, standing on y = 0: metres to the left, and ahead of half way between the axles. */
export interface WheelPlace { x: number; z: number; radius: number }

/** A model may be this much longer or shorter than the settings say, as a share, and its wheels this far away, metres. */
const LENGTH = 0.3;
const PLACE = 0.1;

/** The first thing that is wrong with the model, or null. `places` are in the order of WHEEL_NAMES. */
export function whatIsWrong(model: THREE.Object3D, length: number, places: readonly WheelPlace[]): string | null {
  const names = ['body', ...WHEEL_NAMES.map((w) => `wheel_${w}`)];
  const missing = names.filter((n) => !model.getObjectByName(n));
  if (missing.length) {
    return `Your car model has no object called ${missing.join(' or ')}. The game needs ${names.slice(0, -1).join(', ')} and ${names.at(-1)}, spelled exactly like that.`;
  }
  model.updateMatrixWorld(true);
  const long = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z;
  if (Math.abs(long / length - 1) > LENGTH) {
    return `Your car model is ${say(long)} long, but the settings say ${say(length)}. Model it in meters, facing -Y in Blender, and apply the scale.`;
  }
  const middles = WHEEL_NAMES.map((w) => new THREE.Box3().setFromObject(model.getObjectByName(`wheel_${w}`)!).getCenter(new THREE.Vector3()));
  const [fl, fr, rl, rr] = middles as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  if (fl.z + fr.z < rl.z + rr.z) {
    return 'The front wheels of your car model are behind its rear wheels. If it faces backwards, turn it in Blender so that its front points toward -Y, and apply the rotation.';
  }
  if (fl.x + rl.x < fr.x + rr.x) return 'Left and right are swapped in your car model: wheel_fl and wheel_rl belong on the left, as the driver sees it.';
  const mean = (what: (p: THREE.Vector3, k: number) => number) => middles.reduce((sum, p, k) => sum + what(p, k) / 4, 0);
  const high = mean((p, k) => p.y - places[k]!.radius);
  if (Math.abs(high) > PLACE) return `Your car model is ${say(Math.abs(high))} too ${high > 0 ? 'high' : 'low'}: its wheels have to stand on Z = 0 in Blender.`;
  const aside = Math.hypot(mean((p) => p.x), mean((p) => p.z));
  if (aside > PLACE) return `The origin of your car model is ${say(aside)} off: it belongs on the ground, half way between the axles and between left and right.`;
  for (const [k, w] of WHEEL_NAMES.entries()) {
    const off = Math.hypot(middles[k]!.x - places[k]!.x, middles[k]!.z - places[k]!.z);
    if (off > PLACE) return `Your car's wheel_${w} is ${say(off)} away from where the physics has it. Make wheelbase and track in src/config/physics.ts fit your car.`;
  }
  return null;
}

function say(metres: number): string {
  const [size, unit] = metres < 0.995 ? [metres * 100, 'cm'] : [metres, 'm'];
  return `${size < 99.5 ? size.toPrecision(2) : Math.round(size)} ${unit}`;
}
