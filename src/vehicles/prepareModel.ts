/**
 * Where a thing is in the model of a vehicle often says more than what its material is called. This is done once when such a model has arrived, so that the
 * rest of the game can go by the names in docs/MODELS.md, and nobody has to think of all of them.
 */
import * as THREE from 'three';
import { isGlass, nameInBlender, plainName } from '../assets/fromBlender';
import { PHYSICS } from '../config/physics';
import { isInside } from './cabinLight';
import { CAR_IDS } from './carIds';
import { turnFaces } from './faces';

/** Materials with a meaning of their own: flat things on the dashboard, and lenses and plates that lie in or close to the bodywork. */
export const SPECIAL = /^(gauge(_.*)?|display|screen|plate|reflector|(tail|brake|head|reverse|marker)light|indicator_(left|right)|mirror_(inside|(left|right)(_wide|_hood)?))$/;
/** The glass of a mirror, with its side or without. */
const GLASS = /^mirror(?:_left|_right)?(_wide|_hood)?$/;
/** Without a side in its name it is the one under the windshield if it hangs no further from the middle than this, metres. */
const MIDDLE = 0.4;
/** The lamps that the game lights. */
const LAMP = /^((brake|reverse|tail|head|marker)light|indicator_(left|right))$/;
/** One whose glass is darker than this is made of light alone, and gets a glass that has this share of the colour of that light. */
const DARK = 0.05;
const LENS = 0.3;
/** Where somebody looks out of the windows: metres to the left, above the road and ahead of the origin of the model. */
const EYES: Partial<Record<string, readonly number[]>> = { ...Object.fromEntries(CAR_IDS.map((id) => [id, PHYSICS[id].views.driver])), tractor: PHYSICS.truck.views.driver };

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/** `id` is what the model is called in models.json. */
export function prepareModel(id: string, model: THREE.Object3D): void {
  model.updateWorldMatrix(true, true);
  const all = parts(model);
  const renamed = new Map<string, THREE.Material>();
  /** The same material under another name. */
  const called = (name: string, material: THREE.Material): THREE.Material => {
    const key = `${name} ${material.uuid}`;
    if (!renamed.has(key)) renamed.set(key, Object.assign(material.clone(), { name }));
    return renamed.get(key)!;
  };

  for (const name of ['display', 'screen']) { // somebody has given the name to the object instead of its material
    const own = all.find((part) => plainName(nameInBlender(part) ?? '') === name);
    if (own && !all.some((part) => part.material.name === name)) own.material = called(name, own.material);
  }
  for (const made of new Set(all.map((part) => part.material))) {
    if (!LAMP.test(made.name)) continue;
    const lamp = asLamp(made);
    for (const part of all) if (part.material === made) part.material = lamp;
  }
  // what hangs under the cabin is inside
  for (const part of [model.getObjectByName('cabin'), model.getObjectByName('cabin_far')].flatMap((cabin) => (cabin ? parts(cabin) : []))) {
    const { name } = part.material;
    if (!isGlass(part.material) && !isInside(part.material) && !SPECIAL.test(name) && !GLASS.test(name)) part.material = called(`interior_${name}`, part.material);
  }
  for (const part of all) {
    if (GLASS.test(part.material.name)) for (const [glass, name] of bySide(part)) glass.material = called(name, part.material);
    else if (isGlass(part.material) && EYES[id]) paintFromOutside(part, new THREE.Vector3(...EYES[id] as [number, number, number]));
  }
}

function parts(of: THREE.Object3D): Part[] {
  const list: Part[] = [];
  of.traverse((o) => { if (o instanceof THREE.Mesh) list.push(o as Part); });
  return list;
}

/**
 * A lamp shines only while the game lights it: in the colour of its glass, or in that of the light that it gives in the model all the time. CarModel.ts has to
 * change nothing but how strong that light is. What has no shade in the model could not shine either, and gets an ordinary material.
 */
function asLamp(made: THREE.Material): THREE.MeshStandardMaterial {
  const { name, color, map, side, transparent, opacity, alphaTest, vertexColors } = made as THREE.MeshStandardMaterial;
  const lamp = made instanceof THREE.MeshStandardMaterial ? made : new THREE.MeshStandardMaterial({ name, color, map, side, transparent, opacity, alphaTest, vertexColors });
  const isDark = ({ r, g, b }: THREE.Color) => Math.max(r, g, b) < DARK;
  if (isDark(lamp.emissive)) {
    lamp.emissive.copy(lamp.color);
    lamp.emissiveMap = lamp.map;
  } else if (isDark(lamp.color)) {
    lamp.color.copy(lamp.emissive).multiplyScalar(LENS);
    lamp.map = lamp.emissiveMap;
    lamp.metalness = 0;
  }
  const { r, g, b } = lamp.emissive;
  lamp.emissive.multiplyScalar(1 / Math.max(r, g, b, DARK)); // how bright it is comes from the game (BodyLamps.ts), and only the colour from the model
  lamp.emissiveIntensity = 0;
  return lamp;
}

/**
 * The glass of a mirror belongs to the side on which it hangs. Whoever models one half of a vehicle and mirrors it has the same material on both, perhaps even
 * in one mesh, which is taken apart then. Gives every piece with the name for its material.
 */
function bySide(part: Part): [Part, string][] {
  const { geometry, material: { name } } = part;
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const sides = new Map<string, number[]>();
  for (let k = 0; k < (index ?? at).count; k += 3) {
    const triangle = [k, k + 1, k + 2].map((i) => (index ? index.getX(i) : i));
    const { x } = part.localToWorld(new THREE.Vector3().fromBufferAttribute(at, triangle[0]!));
    const side = name === 'mirror' && Math.abs(x) < MIDDLE ? 'mirror_inside' : `mirror_${x > 0 ? 'left' : 'right'}${GLASS.exec(name)![1] ?? ''}`;
    if (!sides.has(side)) sides.set(side, []);
    sides.get(side)!.push(...triangle);
  }
  return [...sides].map(([side, triangles], i) => {
    const glass = i ? part.clone(false) : part;
    if (i) part.parent!.add(glass);
    if (sides.size > 1) glass.geometry = geometry.clone().setIndex(triangles).toNonIndexed(); // without the corners of the other side
    return [glass, side];
  });
}

/** The driver looks out through clear glass: windows are painted only for those who look in, whichever way round they were made. */
function paintFromOutside(part: Part, eyes: THREE.Vector3): void {
  part.geometry = turnFaces(part.geometry, part.matrixWorld, (place) => place.clone().sub(eyes)); // copies of a window may stand on the other side
  part.material.side = THREE.FrontSide;
}
