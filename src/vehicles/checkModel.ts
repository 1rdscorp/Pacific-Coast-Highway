/** Finds out whether a car, truck or trailer model that somebody has made will work, and says in plain words what to change. */
import * as THREE from 'three';
import { bent, halfThere, hidesRoad, tooMuch, withoutAxle } from './checkParts';
import { boxAround, objectsIn, quoted, type Visible } from './objects';

/** Where the physics has a wheel, or a pair of them, standing on y = 0: metres to the left and ahead of the origin of the model. */
export interface WheelPlace { x: number; z: number; radius: number }

/** What a model has to fit. */
export interface ModelPlan {
  /** What it is called in the messages. */
  what: 'car' | 'supercar' | 'SUV' | 'open 4x4' | 'truck' | 'trailer';
  /** The name of its numbers in config/physics.ts. */
  key: string;
  length: number;
  /** The names of the wheels without "wheel_", left and right on every axle from front to back, and the places in the same order. */
  wheels: readonly string[];
  places: readonly WheelPlace[];
  /** Where the origin belongs, and the numbers in config/physics.ts that say where the wheels are. */
  origin: string;
  settings: string;
  /** Where the driver's eyes are, metres to the left, above the road and ahead of the origin. */
  eyes?: readonly number[];
}

/** A model may be this much longer or shorter than the settings say, as a share, and its wheels this far away, metres. */
const LENGTH = 0.3;
const PLACE = 0.1;

/** The first thing that is wrong with the model, or null. */
export function whatIsWrong(model: THREE.Object3D, plan: ModelPlan): string | null {
  model.updateMatrixWorld(true);
  return missing(model, plan) ?? size(model, plan) ?? wheels(model, plan)
    ?? halfThere(model, plan) ?? hidesRoad(model, plan) ?? bent(model) ?? withoutAxle(model) ?? tooMuch(model, plan);
}

function missing(model: THREE.Object3D, { what, wheels }: ModelPlan): string | null {
  const names = wheels.map((w) => `wheel_${w}`);
  const gone = names.filter((n) => !model.getObjectByName(n));
  const all = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  if (!gone.length) return null;
  if (gone.length < names.length) return `Your ${what} model has no object called ${gone.join(' or ')}. The game needs ${all}.`;
  return `The game cannot find the wheels of your ${what} model. It needs objects called ${all}. The names of meshes and collections do not count.`;
}

function size(model: THREE.Object3D, { what, length }: ModelPlan): string | null {
  const long = (...objects: Visible[]) => boxAround(...objects).getSize(new THREE.Vector3()).z;
  const fits = (metres: number) => Math.abs(metres / length - 1) <= LENGTH;
  const all = objectsIn(model);
  if (fits(long(...all))) return null;
  const { y: high } = boxAround(...all).getSize(new THREE.Vector3());
  if (high > long(...all) && fits(high)) return `Your ${what} model stands on end. Tick +Y Up when you export it.`;
  const own = all.filter((o) => long(o) <= length * (1 + LENGTH));
  const strange = all.find((o) => !own.includes(o));
  if (strange && fits(long(...own))) {
    return `${quoted(strange.object)} is ${say(long(strange))} long, and your ${what} without it ${say(long(...own))}. If it does not belong to the ${what}, hide it in Blender and tick Visible Objects when you export.`;
  }
  return `Your ${what} model is ${say(long(...all))} long, but the settings say ${say(length)}. Model it in meters, at real size, with its front toward -Y in Blender.`;
}

function wheels(model: THREE.Object3D, { what, wheels, places, origin, settings }: ModelPlan): string | null {
  const middles = wheels.map((w) => new THREE.Box3().setFromObject(model.getObjectByName(`wheel_${w}`)!).getCenter(new THREE.Vector3()));
  const [first, last] = [middles.slice(0, 2), middles.slice(-2)] as [[THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3]];
  if (first[0].z + first[1].z < last[0].z + last[1].z) {
    return `The front wheels of your ${what} model are behind its rear wheels. If it faces backwards, turn it in Blender so that its front points toward -Y.`;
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
  const { x: aside, z: ahead } = places[worst]!;
  return `Your ${what}'s wheel_${wheels[worst]} is ${say(away(worst))} away from where the physics has it: its middle belongs at X ${aside.toFixed(2)}, Y ${(-ahead).toFixed(2)} in Blender. Move it there, or ${fit}`;
}

function say(metres: number): string {
  const [size, unit] = metres < 0.995 ? [metres * 100, 'cm'] : [metres, 'm'];
  return `${size < 99.5 ? size.toPrecision(2) : Math.round(size)} ${unit}`;
}
