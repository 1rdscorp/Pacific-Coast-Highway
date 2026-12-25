import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { cullByBox, cullByCopies, instances, paintingMirror } from '../../src/world/inView';

const rnd = random(11);
const between = (a: number, b: number) => a + (b - a) * rnd();

/** What a camera at the origin sees that looks this way. */
function view(yaw: number, fov = 40): { frustum: THREE.Frustum; sees: (p: THREE.Vector3) => boolean } {
  const camera = new THREE.PerspectiveCamera(fov, 1.3, 0.5, 5000);
  camera.position.set(0, 3, 0);
  camera.rotation.set(-0.05, yaw, 0, 'YXZ');
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  return { frustum, sees: (p) => frustum.containsPoint(p) };
}
/** A set of copies, each standing somewhere between these distances from the camera. */
function copies(count: number, nearest: number, furthest: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial(), count);
  mesh.position.set(1000, 0, -500); // like a group that is kept near the camera
  mesh.updateMatrixWorld(true);
  for (let k = 0; k < count; k++) {
    const [angle, away] = [between(0, 2 * Math.PI), between(nearest, furthest)];
    mesh.setMatrixAt(k, new THREE.Matrix4().makeRotationY(between(0, 6)).setPosition(Math.sin(angle) * away - 1000, 0, Math.cos(angle) * away + 500));
  }
  return mesh;
}
/** Whether a corner of one of the copies is in view. */
function oneIsSeen(mesh: THREE.InstancedMesh, sees: (p: THREE.Vector3) => boolean): boolean {
  const at = mesh.geometry.getAttribute('position');
  const [place, p] = [new THREE.Matrix4(), new THREE.Vector3()];
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, place);
    place.premultiply(mesh.matrixWorld);
    for (let c = 0; c < at.count; c++) if (sees(p.fromBufferAttribute(at, c).applyMatrix4(place))) return true;
  }
  return false;
}

afterEach(() => paintingMirror(null));

describe('leaving out what is out of view', () => {
  it('draws copies whenever one of them is in view, and mostly not when none is', () => {
    let [hidden, left] = [0, 0];
    for (let k = 0; k < 400; k++) {
      const mesh = copies(5, 5, 300);
      cullByCopies(mesh, instances(mesh), () => Math.sqrt(3));
      const { frustum, sees } = view(between(0, 6.3));
      const seen = oneIsSeen(mesh, sees);
      if (seen) expect(mesh.intersectsFrustum(frustum)).toBe(true);
      else {
        hidden++;
        if (!mesh.intersectsFrustum(frustum)) left++;
      }
    }
    expect(hidden).toBeGreaterThan(100);
    expect(left / hidden).toBeGreaterThan(0.9);
  });

  it('draws a box whenever some of it is in view, wherever its mesh has been moved to', () => {
    let left = 0;
    for (let k = 0; k < 400; k++) {
      const mesh = new THREE.Mesh();
      mesh.position.set(between(-300, 300), between(-5, 5), between(-300, 300));
      mesh.updateMatrixWorld(true);
      const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(between(5, 80), between(1, 20), between(5, 80)));
      cullByBox(mesh, box);
      const { frustum, sees } = view(between(0, 6.3));
      const some = Array.from({ length: 200 }, () => new THREE.Vector3(between(0, box.max.x), between(0, box.max.y), between(0, box.max.z)).add(mesh.position));
      if (some.some(sees)) expect(mesh.intersectsFrustum(frustum)).toBe(true);
      else if (!mesh.intersectsFrustum(frustum)) left++;
    }
    expect(left).toBeGreaterThan(200);
  });

  it('leaves out small things far away while a mirror is painted, but never the land', () => {
    const { frustum } = view(0);
    const ahead = (metres: number) => {
      const sign = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
      sign.setMatrixAt(0, new THREE.Matrix4().setPosition(0, 0, -metres));
      cullByCopies(sign, instances(sign), () => 1);
      const [road, bridge, land] = [1, 5, Infinity].map((further) => {
        const mesh = new THREE.Mesh();
        mesh.position.z = -metres;
        mesh.updateMatrixWorld(true);
        cullByBox(mesh, new THREE.Box3(new THREE.Vector3(-5, -5, -5), new THREE.Vector3(5, 5, 5)), further);
        return mesh;
      });
      return [sign, road!, bridge!, land!].map((mesh) => mesh.intersectsFrustum(frustum));
    };
    expect(ahead(600)).toEqual([true, true, true, true]);
    paintingMirror({ eye: new THREE.Vector3(), reach: 250 });
    expect(ahead(100)).toEqual([true, true, true, true]);
    expect(ahead(600)).toEqual([false, false, true, true]);
    expect(ahead(2000)).toEqual([false, false, false, true]);
    paintingMirror(null);
    expect(ahead(2000)).toEqual([true, true, true, true]);
  });

  it('does not count copies that are too far away to be drawn', () => {
    const mesh = copies(20, 400, 500);
    cullByCopies(mesh, instances(mesh), () => 2, { eye: new THREE.Vector3(), reach: 380 });
    for (let yaw = 0; yaw < 6.3; yaw += 0.3) expect(mesh.intersectsFrustum(view(yaw).frustum)).toBe(false);
  });
});
