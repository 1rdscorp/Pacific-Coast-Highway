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

export class SoftShadow {
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(
    private readonly scene: THREE.Scene, private readonly origin: FloatingOrigin, private readonly ground: Ground,
    private readonly body: VehicleBody, private readonly strength: number,
  ) {
    const [w, l] = [body.width + 2 * SPREAD, body.length + 2 * SPREAD];
    const geometry = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0x000000, map: patch(w, l), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.name = 'soft shadow';
    this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
  }

  update(): void {
    const { object, restHeight } = this.body;
    const { x, y, z } = object.position;
    const g = this.ground.sample(this.origin.toMapX(x), this.origin.toMapZ(z), y + 0.5);
    const off = g ? y - restHeight - g.height : Infinity;
    this.mesh.visible = off < GONE_AT;
    if (!g || !this.mesh.visible) return;
    this.mesh.material.opacity = this.strength * (1 - Math.max(0, off) / GONE_AT);
    up.set(g.nx, g.ny, g.nz);
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    this.mesh.matrix.makeBasis(left.crossVectors(up, forward), up, forward).setPosition(x, g.height + LIFT, z);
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
