/**
 * A part of a vehicle that leads from one place to another, of which one goes up and down with an axle and the other one does not: a spring, a shock absorber, an arm, a drive shaft. Gives the three ways in
 * which its pieces move. In the frame of the model, metres.
 */
import * as THREE from 'three';

/** An end is known by what lies in this share of the length there: a whole turn of a coil, or both bushings of a wishbone. */
const END = 0.3;

export class Span {
  /** What has moved a piece at the end that stays, one at the end that goes, and one that joins both, from where they were made. */
  readonly stayed = new THREE.Matrix4();
  readonly gone = new THREE.Matrix4();
  readonly stretched = new THREE.Matrix4();
  /** From the one end to the other, as it was made. */
  readonly way = new THREE.Vector3();
  private readonly long: number;

  /** `moves` is given the place of the end that goes as it was made, and has to take it to where that is now. */
  constructor(readonly stays: THREE.Vector3, readonly goes: THREE.Vector3, private readonly moves: (end: THREE.Vector3) => void) {
    this.way.subVectors(goes, stays);
    this.long = this.way.length();
  }

  follow(): void {
    const { stays, goes, way, long, stayed, gone, stretched } = this;
    this.moves(end.copy(goes));
    const now = along.subVectors(end, stays).length();
    along.divideScalar(now);
    turned.setFromUnitVectors(from.copy(way).divideScalar(long), along);
    stayed.makeRotationFromQuaternion(turned);
    gone.copy(stayed).setPosition(from.copy(goes).applyQuaternion(turned).negate().add(end));
    // what lies a metre further along has to go so much further
    const more = now / long - 1;
    const { x, y, z } = along;
    stretched.set(
      1 + more * x * x, more * x * y, more * x * z, 0,
      more * x * y, 1 + more * y * y, more * y * z, 0,
      more * x * z, more * y * z, 1 + more * z * z, 0,
      0, 0, 0, 1,
    ).multiply(stayed);
    holdStill(stayed, stays);
    holdStill(stretched, stays);
  }

  /** Where a place of it lies, as it was made: 0 at the end that stays, 1 at the end that goes. */
  share(place: THREE.Vector3): number {
    return from.copy(place).sub(this.stays).dot(this.way) / this.way.lengthSq();
  }
}

/** Lets a matrix turn and stretch about a place, which stays where it is. */
function holdStill(matrix: THREE.Matrix4, place: THREE.Vector3): void {
  matrix.setPosition(from.copy(place).applyMatrix4(matrix).negate().add(place));
}

/**
 * The two ends of a part that lies roughly along this axis, or else along the one in which it is longest: on a line through the middles of what there is at either end. The one with the smaller number first.
 */
export function endsOf(shapes: readonly THREE.BufferGeometry[], axis?: 'x' | 'y'): [THREE.Vector3, THREE.Vector3] {
  const box = new THREE.Box3();
  for (const shape of shapes) box.union(new THREE.Box3().setFromBufferAttribute(shape.getAttribute('position') as THREE.BufferAttribute));
  const size = box.getSize(new THREE.Vector3());
  const a = axis ?? (size.x > Math.max(size.y, size.z) ? 'x' : size.y > size.z ? 'y' : 'z');
  const [first, last] = [new THREE.Box3(), new THREE.Box3()];
  for (const shape of shapes) {
    const at = shape.getAttribute('position');
    for (let k = 0; k < at.count; k++) {
      from.fromBufferAttribute(at, k);
      const share = (from[a] - box.min[a]) / (size[a] || 1);
      if (share <= END) first.expandByPoint(from);
      if (share >= 1 - END) last.expandByPoint(from);
    }
  }
  const [low, high] = [first, last].map((slice) => slice.getCenter(new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3];
  const line = new THREE.Vector3().subVectors(high, low).divideScalar(high[a] - low[a] || 1);
  const before = low.clone();
  return [low.addScaledVector(line, box.min[a] - low[a]), high.copy(before).addScaledVector(line, box.max[a] - before[a])];
}

const end = new THREE.Vector3();
const along = new THREE.Vector3();
const from = new THREE.Vector3();
const turned = new THREE.Quaternion();
