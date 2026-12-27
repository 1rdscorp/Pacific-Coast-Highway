/**
 * Remembers where a body was after the last two physics ticks and shows its model in between, so
 * movement looks smooth at any frame rate. Positions are kept in MAP coordinates, which do not
 * change when the origin jumps.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../core/origin';

export class SmoothPose {
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly fromTurn = new THREE.Quaternion();
  private readonly toTurn = new THREE.Quaternion();

  /** Call after every physics tick. */
  record(x: number, y: number, z: number, turn: THREE.QuaternionLike): void {
    this.from.copy(this.to);
    this.fromTurn.copy(this.toTurn);
    this.to.set(x, y, z);
    this.toTurn.copy(turn);
  }

  /** Forgets the past, after the body was put somewhere else. */
  jump(x: number, y: number, z: number, turn: THREE.QuaternionLike): void {
    this.record(x, y, z, turn);
    this.record(x, y, z, turn);
  }

  /** Where the body was `alpha` of the way from the older tick to the newer one. */
  between(alpha: number, position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    position.lerpVectors(this.from, this.to, alpha);
    quaternion.slerpQuaternions(this.fromTurn, this.toTurn, alpha);
  }

  /** Puts `object` (a child of the scene) there. */
  show(object: THREE.Object3D, alpha: number, origin: FloatingOrigin): void {
    this.between(alpha, object.position, object.quaternion);
    object.position.x = origin.toLocalX(object.position.x);
    object.position.z = origin.toLocalZ(object.position.z);
  }
}
