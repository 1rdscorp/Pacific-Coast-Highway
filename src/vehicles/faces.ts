/**
 * Which way the triangles of a model face. In Blender both sides of everything are painted, so nobody notices there which one is the front. Where only one
 * side should be seen in the game, the triangles are turned the right way round here.
 */
import * as THREE from 'three';

/** The driver sees the dashboard and the mirrors from behind, and a little from above. */
export const TO_DRIVER = new THREE.Vector3(0, 0.3, -1);

/** The way a triangle faces, as long as twice its area. */
export const facing = ([a, b, c]: readonly THREE.Vector3[]): THREE.Vector3 => new THREE.Vector3().subVectors(b!, a!).cross(new THREE.Vector3().subVectors(c!, a!));

/**
 * Turns the front of every triangle to the side that `wanted` gives for a place on it. `into` leads from the shape to the frame of the vehicle, which is
 * that of the places too.
 */
export function turnFaces(shape: THREE.BufferGeometry, into: THREE.Matrix4, wanted: (place: THREE.Vector3) => THREE.Vector3): void {
  const at = shape.getAttribute('position');
  const index = Array.from(shape.getIndex()?.array ?? { length: at.count }, (v, k) => v ?? k);
  const front = Math.sign(into.determinant()); // of a mirrored part three.js paints the other side
  for (let k = 0; k < index.length; k += 3) {
    const corners = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(at, index[k + i]!).applyMatrix4(into));
    if (facing(corners).dot(wanted(corners[0]!)) * front < 0) [index[k + 1], index[k + 2]] = [index[k + 2]!, index[k + 1]!];
  }
  shape.setIndex(index);
}
