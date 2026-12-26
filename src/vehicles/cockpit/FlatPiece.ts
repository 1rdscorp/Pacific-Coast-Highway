/** A flat piece of a dashboard whose picture the game makes: every mesh of the model with a material of that name, together. */
import * as THREE from 'three';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { TO_DRIVER, turnFaces } from '../faces';
import { lieFlat } from './flat';

export class FlatPiece {
  /** Metres. */
  readonly width: number;
  readonly height: number;
  /** In the frame of the model. */
  readonly middle = new THREE.Vector3();

  /** Null if the model has none. */
  static find(model: THREE.Object3D, name: string): FlatPiece | null {
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === name) meshes.push(o);
    });
    return meshes.length ? new FlatPiece(model, meshes) : null;
  }

  private constructor(model: THREE.Object3D, private readonly meshes: THREE.Mesh[]) {
    model.updateWorldMatrix(true, true);
    const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const box = new THREE.Box3();
    const { width, height, uv } = lieFlat(meshes.map((mesh) => {
      const into = new THREE.Matrix4().multiplyMatrices(toModel, mesh.matrixWorld);
      mesh.geometry = turnFaces(mesh.geometry, into, () => TO_DRIVER);
      const at = mesh.geometry.getAttribute('position');
      const corners = Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
      for (const p of corners) box.expandByPoint(p);
      return { corners, triangles: mesh.geometry.getIndex()!.array };
    }));
    box.getCenter(this.middle);
    this.width = width;
    this.height = height;
    meshes.forEach((mesh, i) => {
      mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv[i]!, 2));
      mesh.layers.set(ONLY_MAIN_VIEW); // nobody can read it in a mirror
      mesh.castShadow = false;
    });
  }

  /** From now on it looks like this. `seen` is called whenever the main view is about to paint it, and may still change its picture. */
  wear(material: THREE.Material, seen: () => void): void {
    this.meshes.forEach((mesh, i) => {
      mesh.material = material;
      if (i === 0) mesh.onBeforeRender = seen;
    });
  }

  /** Nothing of it is painted while it is hidden. */
  set visible(on: boolean) {
    for (const mesh of this.meshes) mesh.visible = on;
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
