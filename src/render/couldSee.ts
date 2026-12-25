/**
 * Whether a camera could see anything of a mesh if nothing were in the way. This looks at every triangle, which is far too slow for
 * every frame. It is for finding out once about things that never move for that camera, such as the truck in its own mirrors.
 */
import * as THREE from 'three';

export function couldSee(camera: THREE.PerspectiveCamera, mesh: THREE.Mesh): boolean {
  const { geometry, material } = mesh;
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const solid = (material as THREE.Material).side === THREE.FrontSide;
  // all in the mesh's own frame
  toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  const { planes } = view.setFromProjectionMatrix(toView, camera.coordinateSystem, camera.reversedDepth);
  mesh.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
  for (let k = 0; k < (index ?? at).count; k += 3) {
    corners.forEach((p, i) => p.fromBufferAttribute(at, index ? index.getX(k + i) : k + i));
    if (solid && !triangle.isFrontFacing(ray.subVectors(triangle.a, eye))) continue;
    if (planes.every((plane) => corners.some((p) => plane.distanceToPoint(p) > 0))) return true;
  }
  return false;
}

const triangle = new THREE.Triangle();
const corners = [triangle.a, triangle.b, triangle.c];
const toView = new THREE.Matrix4();
const view = new THREE.Frustum();
const eye = new THREE.Vector3();
const ray = new THREE.Vector3();
