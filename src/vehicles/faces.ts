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
 * A copy of a shape in which the front of every triangle is on the side that `wanted` gives for a place on it. `into` leads from the shape to the frame of the
 * vehicle, which is that of the places too.
 */
export function turnFaces(shape: THREE.BufferGeometry, into: THREE.Matrix4, wanted: (place: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  // every triangle gets corners of its own: light goes by the normals there, and a neighbour may face the other way
  const turned = shape.getIndex() ? shape.toNonIndexed() : shape.clone();
  const { position, normal, tangent } = turned.attributes as Partial<typeof turned.attributes>;
  const place = (corner: number) => new THREE.Vector3().fromBufferAttribute(position!, corner);
  const front = Math.sign(into.determinant()); // of a mirrored part three.js paints the other side
  const index: number[] = [];
  for (let k = 0; k + 2 < position!.count; k += 3) {
    const corners = [k, k + 1, k + 2];
    const places = corners.map((c) => place(c).applyMatrix4(into));
    if (facing(places).dot(wanted(places[0]!)) * front < 0) corners.reverse();
    index.push(...corners);
    const side = facing(corners.map(place));
    for (const c of corners) {
      if (!normal || new THREE.Vector3().fromBufferAttribute(normal, c).dot(side) >= 0) continue;
      // with all four numbers of the tangent turned as well, a bump on one side is a dent on the other
      for (const list of [normal, tangent]) for (let i = 0; i < (list?.itemSize ?? 0); i++) list!.setComponent(c, i, -list!.getComponent(c, i));
    }
  }
  return turned.setIndex(index);
}
