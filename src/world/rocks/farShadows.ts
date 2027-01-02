/**
 * Leaves something out of the furthest picture of the sun's shadows, which covers hundreds of metres with pixels of a quarter of a metre: the land itself throws the shadows
 * that one sees there.
 */
import * as THREE from 'three';

/** What these pictures cover. Whoever makes them says so (SunShadows.ts): in a wide window the picture before covers hundreds of metres as well. */
export const furthest = new WeakSet<THREE.Frustum>();

/** What those of the sun cover while it does not shine and only headlights throw shadows (LampShadows.ts). Whatever is drawn without asking where it stands has to look out for this. */
export const NOTHING = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(), -1e9)));

export function noFarShadow(mesh: THREE.Mesh): void {
  const inView = mesh.intersectsFrustum.bind(mesh);
  mesh.intersectsFrustum = (view) => !furthest.has(view as THREE.Frustum) && inView(view);
}
