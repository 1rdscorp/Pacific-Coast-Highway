/** The objects of a model as somebody sees them in Blender. An object with several materials arrives in pieces, one for each of them. */
import * as THREE from 'three';
import { nameInBlender } from '../assets/fromBlender';

/** Something that can be seen, without what hangs on it. */
export interface Visible { object: THREE.Object3D; pieces: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] }

export function objectsIn(model: THREE.Object3D): Visible[] {
  const all = new Map<THREE.Object3D, Visible>();
  model.traverse((piece) => {
    if (!(piece instanceof THREE.Mesh)) return;
    let object: THREE.Object3D = piece;
    while (nameInBlender(object) === undefined && object.parent) object = object.parent;
    if (nameInBlender(object) === undefined) object = piece; // a model from another program may not have names
    if (!all.has(object)) all.set(object, { object, pieces: [] });
    all.get(object)!.pieces.push(piece);
  });
  return [...all.values()];
}

/** Every corner of a part and of what hangs on it. `into` leads from the frame of the scene to the one in which they are wanted. */
export function cornersOf(part: THREE.Object3D, into: THREE.Matrix4): THREE.Vector3[] {
  const list: THREE.Vector3[] = [];
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    const all = new THREE.Matrix4().multiplyMatrices(into, o.matrixWorld);
    for (let k = 0; k < at.count; k++) list.push(new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(all));
  });
  return list;
}

/** The box around objects in the frame of the scene. Unlike that of three.js it fits those that are turned, too. */
export function boxAround(...objects: readonly Visible[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const { geometry, matrixWorld } of objects.flatMap(({ pieces }) => pieces)) {
    const at = geometry.getAttribute('position');
    for (let k = 0; k < at.count; k++) box.expandByPoint(corner.fromBufferAttribute(at, k).applyMatrix4(matrixWorld));
  }
  return box;
}

/** What to call an object in a message. */
export const quoted = (object: THREE.Object3D): string => `"${nameInBlender(object) ?? object.name}"`;

const corner = new THREE.Vector3();
