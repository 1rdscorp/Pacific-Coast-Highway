/** Finds out whether a car, truck or trailer model that somebody has made will work, and says in plain words what to change. */
import * as THREE from 'three';

/** Where the physics has a wheel, or a pair of them, standing on y = 0: metres to the left and ahead of the origin of the model. */
export interface WheelPlace { x: number; z: number; radius: number }

/** What a model has to fit. */
export interface ModelPlan {
  /** What it is called in the messages. */
  what: 'car' | 'truck' | 'trailer';
  length: number;
  /** The names of the wheels without "wheel_", left and right on every axle from front to back, and the places in the same order. */
  wheels: readonly string[];
  places: readonly WheelPlace[];
  /** Where the origin belongs, and the numbers in config/physics.ts that say where the wheels are. */
  origin: string;
  settings: string;
}

/** A model may be this much longer or shorter than the settings say, as a share, and its wheels this far away, metres. */
const LENGTH = 0.3;
const PLACE = 0.1;

/** The first thing that is wrong with the model, or null. */
export function whatIsWrong(model: THREE.Object3D, { what, length, wheels, places, origin, settings }: ModelPlan): string | null {
  const names = ['body', ...wheels.map((w) => `wheel_${w}`)];
  const missing = names.filter((n) => !has(model, n));
  if (missing.length) {
    return `Your ${what} model has no object called ${missing.join(' or ')}. The game needs ${names.slice(0, -1).join(', ')} and ${names.at(-1)}, spelled exactly like that.`;
  }
  model.updateMatrixWorld(true);
  const long = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z;
  if (Math.abs(long / length - 1) > LENGTH) {
    return `Your ${what} model is ${say(long)} long, but the settings say ${say(length)}. Model it in meters, facing -Y in Blender, and apply the scale.`;
  }
  const middles = wheels.map((w) => new THREE.Box3().setFromObject(model.getObjectByName(`wheel_${w}`)!).getCenter(new THREE.Vector3()));
  const [first, last] = [middles.slice(0, 2), middles.slice(-2)] as [[THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3]];
  if (first[0].z + first[1].z < last[0].z + last[1].z) {
    return `The front wheels of your ${what} model are behind its rear wheels. If it faces backwards, turn it in Blender so that its front points toward -Y, and apply the rotation.`;
  }
  const mean = (of: (p: THREE.Vector3, k: number) => number) => middles.reduce((sum, p, k) => sum + of(p, k) / middles.length, 0);
  if (mean((p, k) => (k % 2 ? -p.x : p.x)) < 0) {
    return `Left and right are swapped in your ${what} model: ${wheels.filter((_, k) => k % 2 === 0).map((w) => `wheel_${w}`).join(' and ')} belong on the left, as the driver sees it.`;
  }
  const high = mean((p, k) => p.y - places[k]!.radius);
  if (Math.abs(high) > PLACE) return `Your ${what} model is ${say(Math.abs(high))} too ${high > 0 ? 'high' : 'low'}: its wheels have to stand on Z = 0 in Blender.`;
  const fit = `make ${settings} in src/config/physics.ts fit your ${what}.`;
  const [x, z] = [mean((p, k) => p.x - places[k]!.x), mean((p, k) => p.z - places[k]!.z)];
  const all = Math.hypot(x, z);
  const away = (k: number, dx = 0, dz = 0) => Math.hypot(middles[k]!.x - places[k]!.x - dx, middles[k]!.z - places[k]!.z - dz);
  // the origin is to blame if all wheels are off in much the same way; if only one axle is, the model has another wheelbase
  if (all > PLACE && wheels.every((_, k) => away(k, x, z) < Math.max(PLACE, all / 2))) {
    return `The origin of your ${what} model is ${say(all)} off: it belongs ${origin}. If it is there, all wheels are somewhere else: then ${fit}`;
  }
  const worst = wheels.reduce((most, _, k) => (away(k) > away(most) + 0.001 ? k : most), 0);
  if (away(worst) <= PLACE) return null;
  return `Your ${what}'s wheel_${wheels[worst]} is ${say(away(worst))} away from where the physics has it. ${fit[0]!.toUpperCase()}${fit.slice(1)}`;
}

/**
 * In Blender an object and the mesh inside it have names of their own. Only that of the object counts here: a mesh of several materials
 * arrives in pieces, and the first of them would turn without the rest of the wheel. The loader notes the names of objects in userData.
 */
function has(model: THREE.Object3D, name: string): boolean {
  const found = model.getObjectByName(name);
  return !!found && (found.userData.name !== undefined || found.parent?.userData.name === undefined);
}

function say(metres: number): string {
  const [size, unit] = metres < 0.995 ? [metres * 100, 'cm'] : [metres, 'm'];
  return `${size < 99.5 ? size.toPrecision(2) : Math.round(size)} ${unit}`;
}
