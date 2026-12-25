/**
 * The glass of one mirror in the model of a truck: every mesh whose material is called `mirror_left`, `mirror_right`,
 * `mirror_left_wide`, `mirror_right_wide`, `mirror_left_hood` or `mirror_right_hood`. It shows a live picture instead of the material
 * that it came with.
 */
import * as THREE from 'three';
import { ONLY_MAIN_VIEW } from './layers';

/** Share of the light that the glass gives back. */
const TINT = 0.92;

export class MirrorGlass {
  /** Its middle, in the vehicle's own frame. */
  readonly middle = new THREE.Vector3();
  /** How high it is on the page, pixels. Set at every painting of the main view that shows the glass and not only its back. */
  pixels = 0;
  private readonly material: THREE.MeshBasicMaterial;

  /** Null if the vehicle has no glass of that name. `shape` is the width of the picture compared with its height. */
  static find(vehicle: THREE.Object3D, mirror: string, shape: number): MirrorGlass | null {
    const name = `mirror_${mirror}`;
    const meshes: THREE.Mesh[] = [];
    vehicle.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === name) meshes.push(o);
    });
    return meshes.length ? new MirrorGlass(vehicle, name, meshes, shape) : null;
  }

  private constructor(private readonly vehicle: THREE.Object3D, name: string, private readonly meshes: THREE.Mesh[], shape: number) {
    this.material = new THREE.MeshBasicMaterial({ name, color: new THREE.Color(TINT, TINT, TINT), fog: false });
    vehicle.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const corners = meshes.map((mesh) => {
      mesh.geometry = (mesh.geometry as THREE.BufferGeometry).clone(); // other copies of the model share it
      const into = new THREE.Matrix4().copy(vehicle.matrixWorld).invert().multiply(mesh.matrixWorld);
      const at = mesh.geometry.getAttribute('position');
      return Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
    });
    for (const list of corners) for (const p of list) box.expandByPoint(p);
    box.getCenter(this.middle);
    const size = box.getSize(new THREE.Vector3());
    // the picture fills the glass without being stretched, so some of it may be cut off
    const wide = Math.max(size.x, size.y * shape);
    const high = wide / shape;
    meshes.forEach((mesh, i) => {
      // This does not depend on the texture coordinates of the model. The right edge of the picture is what the camera sees on its right:
      // looking back, that is the truck's left. So on the glass left stays left, as in any mirror.
      const uv = corners[i]!.flatMap((p) => [0.5 + (p.x - this.middle.x) / wide, 0.5 + (p.y - this.middle.y) / high]);
      mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      mesh.material = this.material;
      mesh.layers.set(ONLY_MAIN_VIEW); // a mirror cannot paint a picture while it shows it
      mesh.onBeforeRender = (gl, _scene, camera) => this.look(gl, camera, size.y);
    });
  }

  set picture(picture: THREE.Texture) {
    this.material.map = picture;
  }

  /** The main view is about to paint it. */
  private look(gl: THREE.WebGLRenderer, camera: THREE.Camera, height: number): void {
    const eye = this.vehicle.worldToLocal(from.setFromMatrixPosition(camera.matrixWorld));
    if (eye.z > this.middle.z) return; // from in front there is only the back of the mirror
    this.pixels = (height / eye.distanceTo(this.middle)) * camera.projectionMatrix.elements[5]! * 0.5 * gl.domElement.clientHeight;
  }

  dispose(): void {
    this.material.dispose();
    for (const mesh of this.meshes) mesh.geometry.dispose();
  }
}

const from = new THREE.Vector3();
