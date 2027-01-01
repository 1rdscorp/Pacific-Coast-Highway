/** A piece of a model with plain numbers, however the file has stored them: for parts whose corners the game moves by itself. */
import * as THREE from 'three';

/** `into` leads to the frame in which the corners are wanted. */
export function plainShape(geometry: THREE.BufferGeometry, into: THREE.Matrix4): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  const { count } = geometry.getAttribute('position');
  for (const [name, list] of Object.entries(geometry.attributes) as [string, THREE.BufferAttribute][]) {
    const all = new Float32Array(count * list.itemSize);
    for (let k = 0; k < count; k++) for (let i = 0; i < list.itemSize; i++) all[k * list.itemSize + i] = list.getComponent(k, i);
    shape.setAttribute(name, new THREE.BufferAttribute(all, list.itemSize));
  }
  const given = geometry.getIndex();
  const index = Array.from({ length: (given ?? geometry.getAttribute('position')).count }, (_, k) => (given ? given.getX(k) : k));
  if (into.determinant() < 0) { // a mirrored copy has its triangles turned over
    for (let k = 0; k + 2 < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2]!, index[k + 1]!];
  }
  shape.setIndex(index);
  if (!shape.getAttribute('normal')) shape.computeVertexNormals();
  return shape.applyMatrix4(into);
}
