/**
 * A soft dark patch on the ground under a vehicle, where daylight cannot reach. On Low, which has no real
 * shadows, it is what keeps the car from seeming to float.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { VehicleBody } from './Vehicle';

/** The patch reaches this far past the body on every side, metres. */
const SPREAD = 0.45;
/** It fades out by the time the vehicle is this far off the ground, metres. */
const GONE_AT = 1.6;
/** Height above the ground, just enough not to flicker. */
const LIFT = 0.025;
/** The patch bends with the ground at this many places across and along. */
const BENDS = { across: 5, along: 9 };

export class SoftShadow {
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly flat: THREE.BufferAttribute;

  constructor(
    private readonly scene: THREE.Scene, private readonly origin: FloatingOrigin, private readonly ground: Ground,
    private readonly body: VehicleBody, private readonly strength: number,
  ) {
    const [w, l] = [body.width + 2 * SPREAD, body.length + 2 * SPREAD];
    const geometry = new THREE.PlaneGeometry(w, l, BENDS.across - 1, BENDS.along - 1).rotateX(-Math.PI / 2);
    this.flat = geometry.getAttribute('position').clone() as THREE.BufferAttribute;
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0x000000, map: patch(w, l), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.name = 'soft shadow';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(): void {
    const { object, middle, restHeight } = this.body;
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    const { y } = object.position;
    const x = object.position.x + forward.x * middle.z;
    const z = object.position.z + forward.z * middle.z;
    const g = this.ground.sample(this.origin.toMapX(x), this.origin.toMapZ(z), y + 0.5);
    const off = g ? y - restHeight - g.height : Infinity;
    this.mesh.visible = off < GONE_AT;
    if (!g || !this.mesh.visible) return;
    this.mesh.material.opacity = this.strength * (1 - Math.max(0, off) / GONE_AT);
    up.set(g.nx, g.ny, g.nz);
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    left.crossVectors(up, forward);
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < at.count; k++) {
      const [u, v] = [this.flat.getX(k), this.flat.getZ(k)];
      const [dx, dz] = [left.x * u + forward.x * v, left.z * u + forward.z * v];
      const level = left.y * u + forward.y * v; // of the slope under the middle
      const h = this.ground.height(this.origin.toMapX(x + dx), this.origin.toMapZ(z + dz), y + 0.5) - g.height;
      at.setXYZ(k, dx, Math.min(Math.max(h, level - 1), level + 1) + LIFT, dz);
    }
    at.needsUpdate = true;
    this.mesh.matrix.makeTranslation(x, g.height, z);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

/** Dark under the body, fading over the last part to nothing at the edge. */
function patch(width: number, length: number): THREE.DataTexture {
  const [w, h] = [32, 64];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // metres inside the nearest side and end
      const side = Math.min(i + 0.5, w - i - 0.5) * (width / w);
      const end = Math.min(j + 0.5, h - j - 0.5) * (length / h);
      const fade = (d: number) => { const t = Math.min(1, d / (2.2 * SPREAD)); return t * t * (3 - 2 * t); };
      data[(j * w + i) * 4 + 3] = 255 * fade(side) * fade(end);
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const up = new THREE.Vector3();
const forward = new THREE.Vector3();
const left = new THREE.Vector3();
