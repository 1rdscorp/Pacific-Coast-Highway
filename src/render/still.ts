import type * as THREE from 'three';

/**
 * Tells three.js that this and all that belongs to it stand still, so that it need not work out in every frame where they are. When the origin of the scene moves they go along. Whoever moves one of
 * them after all calls updateMatrix() for it, and then updateMatrixWorld(true).
 */
export function standStill(thing: THREE.Object3D): void {
  thing.traverse((part) => {
    part.updateMatrix();
    part.matrixAutoUpdate = false;
  });
}
