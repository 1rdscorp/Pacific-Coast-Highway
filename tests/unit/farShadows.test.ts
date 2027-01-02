/** What is small stays out of the furthest picture of the sun's shadows, and out of no other, however wide the window is. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { SLICES, SunShadows } from '../../src/world/atmosphere/SunShadows';
import { cullByBox } from '../../src/world/inView';
import { LampShadows } from '../../src/world/light/LampShadows';
import { noFarShadow } from '../../src/world/rocks/farShadows';

it('leaves a thing out of the furthest shadow picture alone', () => {
  const sun = new THREE.Object3D() as THREE.Light;
  sun.position.set(300, 400, 200);
  sun.updateMatrixWorld();
  const box = new THREE.Box3(new THREE.Vector3(-1, 0, -13), new THREE.Vector3(1, 1, -11));
  const [thing, land] = [new THREE.Mesh(), new THREE.Mesh()];
  for (const mesh of [thing, land]) cullByBox(mesh, box);
  noFarShadow(thing);
  for (const { shadows: settings, lamps } of [GRAPHICS.medium, GRAPHICS.high]) for (const aspect of [4 / 3, 16 / 9, 21 / 9, 32 / 9]) for (const fov of [45, 55, 80]) {
    const view = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80000);
    view.position.y = 2;
    view.updateMatrixWorld();
    const shadows = new (lamps.shadows ? LampShadows : SunShadows)(settings!.mapSize, settings!.distance); // as the atmosphere does it
    shadows.updateMatrices(sun, view);
    const pictures = Array.from({ length: SLICES }, (_, i) => shadows.getFrustum(i));
    const where = `${fov} degrees, ${aspect.toFixed(2)} times as wide as high`;
    expect(pictures.map((p) => land.intersectsFrustum(p)), where).toEqual([true, true, true]);
    expect(pictures.map((p) => thing.intersectsFrustum(p)), where).toEqual([true, true, false]);
    const eye = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    expect(thing.intersectsFrustum(eye), where).toBe(true);
  }
});
