/** A part of a model that turns about an axis, wherever its own origin is: the steering wheel, a needle, the plate that carries the trailer. */
import * as THREE from 'three';
import type { Axis } from './axes';

export class Turning {
  private readonly straight: THREE.Quaternion;
  /** From the axis to the origin of the part as it was made. */
  private readonly arm: THREE.Vector3;

  constructor(readonly part: THREE.Object3D, private readonly axis: Axis) {
    this.straight = part.quaternion.clone();
    this.arm = part.position.clone().sub(axis.at);
  }

  /** Turns it so far from the way it was made, radians: clockwise for somebody who looks along the axis. */
  turn(angle: number): void {
    const { part, axis } = this;
    turned.setFromAxisAngle(axis.along, angle);
    part.quaternion.multiplyQuaternions(turned, this.straight);
    part.position.copy(this.arm).applyQuaternion(turned).add(axis.at);
  }
}

const turned = new THREE.Quaternion();
