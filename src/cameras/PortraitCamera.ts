/**
 * Shows a truck from the front corner on the driver's side while the player is choosing a vehicle. From behind, where the camera hangs
 * on the road, there is nothing to be seen but the doors of its trailer.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';

/** It stands at least this high above the ground, metres. */
const CLEARANCE = 1.2;

export class PortraitCamera {
  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  update(camera: THREE.PerspectiveCamera, { object, views }: Vehicle): void {
    const { from, aim } = views.portrait!;
    const at = camera.position.copy(from).applyQuaternion(object.quaternion).add(object.position);
    at.y = Math.max(at.y, this.ground.height(this.origin.toMapX(at.x), this.origin.toMapZ(at.z), at.y + 3) + CLEARANCE);
    camera.up.set(0, 1, 0);
    camera.lookAt(looksAt.copy(aim).applyQuaternion(object.quaternion).add(object.position));
  }
}

const looksAt = new THREE.Vector3();
