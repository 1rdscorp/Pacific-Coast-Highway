/**
 * Leaves something out of the coarsest picture of the sun's shadows, which covers hundreds of metres with pixels of a quarter of a metre: the land itself throws the shadows
 * that one sees there.
 */
import type * as THREE from 'three';

/** Pictures of the sun that cover more than this from one side to the other are the coarse ones, metres. */
const WIDE = 260;

export function noFarShadow(mesh: THREE.Mesh): void {
  const inView = mesh.intersectsFrustum.bind(mesh);
  mesh.intersectsFrustum = (view) => {
    const [right, left] = (view as THREE.Frustum).planes as [THREE.Plane, THREE.Plane];
    // the sun sees everything from one direction, so the two sides of its picture face each other
    const straight = right.normal.dot(left.normal) < -0.9999;
    return !(straight && right.constant + left.constant > WIDE) && inView(view);
  };
}
