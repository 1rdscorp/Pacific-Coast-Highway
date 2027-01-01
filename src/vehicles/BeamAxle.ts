/**
 * An axle whose two wheels are tied together by a beam. When one of them climbs onto a rock the beam leans, and both wheels lean with it. Where they are then follows from how far each of them
 * is above its place, and the beam is as long as ever. In the frame of the model: x to the left, y up, z ahead, metres.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';

export class BeamAxle {
  /** From where anything on the beam was made to where it is now. */
  readonly moved = new THREE.Matrix4();
  /** How far the left side is up, radians, and how far all of it has moved to the left, metres. */
  lean = 0;
  aside = 0;
  /** Half way between the two hubs, and from there to either, as they were made. */
  private readonly middle = new THREE.Vector3();
  private readonly half: number;

  /** `highest`: the bump stops between the wheels do not let its middle get further up than this. One of its wheels can. */
  constructor(left: THREE.Vector3, right: THREE.Vector3, private readonly highest: number) {
    this.middle.addVectors(left, right).divideScalar(2);
    this.half = (left.x - right.x) / 2;
  }

  /** So far are its hubs above the places where they were made, and so far has all of it moved to the left. */
  stand(left: number, right: number, aside: number): void {
    const { middle, moved } = this;
    this.aside = aside;
    this.lean = Math.asin(clamp((left - right) / (2 * this.half), -1, 1));
    const up = Math.min((left + right) / 2, this.highest);
    moved.makeRotationZ(this.lean);
    moved.setPosition(place.copy(middle).applyMatrix4(moved).negate().add(middle).add(shift.set(aside, up, 0)));
  }

  /** How far a place is from the line between its hubs. */
  distance({ y, z }: THREE.Vector3): number {
    return Math.hypot(y - this.middle.y, z - this.middle.z);
  }
}

const place = new THREE.Vector3();
const shift = new THREE.Vector3();
