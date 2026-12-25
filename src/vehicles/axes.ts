/**
 * Finds out from its shape about which line a part of a model turns: a steering wheel is round, and a needle is flat. In Blender people turn, copy and apply
 * things in every order, so the axes and the origin of a part need not have anything to do with that. Where they fit they count, because they are exact.
 */
import * as THREE from 'three';
import { TO_DRIVER } from './faces';

/** In the frame that the part hangs in. `along` is one long and points away from the driver, for whom the part turns clockwise about it. */
export interface Axis { at: THREE.Vector3; along: THREE.Vector3 }

/** Cosine of 5 degrees: the part's own axis fits if it is no further off than that. A blade that slopes towards its tip is a little askew itself. */
const FITS = 0.9962;
/** The rim of a steering wheel is what is further from the axis than this share of its radius. */
const RIM = 0.85;
/** The part's own origin fits if it is no further from the middle of the rim than this share of the radius. */
const CENTRED = 0.03;
/** The axle of a needle may be so far off its end or its side, and its tail so long, as shares of what is on the other side of the axle. */
const AXLE = { off: 0.25, tail: 0.8 };
/** Whatever is thicker than this share of its radius is no steering wheel, and a needle has to be thinner than this share of its width. */
const FLAT = { wheel: 0.15, needle: 0.6 };

/** Square to the rim of a steering wheel, and through the middle of it. */
export function axisOfWheel(wheel: THREE.Object3D, model: THREE.Object3D): Axis {
  const axis = ownAxis(wheel, model);
  const all = corners(wheel);
  if (!all.length) return axis;
  const middle = middleOf(all);
  let radius = 0;
  let { thin } = spread(all);
  for (let look = 0; look < 2; look++) { // the pad, the spokes and a piece of the column disturb the first one
    const far = all.map((p) => beside(p, middle, thin.along));
    radius = far.reduce((most, r) => Math.max(most, r), 0);
    ({ thin } = spread(all.filter((_, k) => far[k]! > RIM * radius)));
  }
  if (thin.far > FLAT.wheel * radius) return axis;
  straighten(axis, thin.along, wheel, model);
  if (beside(axis.at, middle, axis.along) > CENTRED * radius) axis.at.copy(middle);
  return axis;
}

/** Square to the flat side of a needle, and through its origin. */
export function axisOfNeedle(needle: THREE.Object3D, model: THREE.Object3D): Axis {
  const axis = ownAxis(needle, model);
  const all = corners(needle);
  if (!all.length) return axis;
  const { wide, thin } = spread(all);
  if (thin.far < FLAT.needle * wide.far) straighten(axis, thin.along, needle, model);
  return axis;
}

/**
 * Whether a needle can turn about its origin: that has to be on it, and clearly nearer to one end than to the other. How far in front of it or behind it does not
 * matter.
 */
export function hasAxle(needle: THREE.Object3D): boolean {
  const all = corners(needle);
  if (!all.length) return true;
  const { long, wide } = spread(all);
  const reach = ({ along }: Reach) => {
    const places = all.map((p) => p.clone().sub(needle.position).dot(along));
    return [-places.reduce((low, v) => Math.min(low, v), Infinity), places.reduce((high, v) => Math.max(high, v), -Infinity)].sort((a, b) => a - b) as [number, number];
  };
  const [tail, tip] = reach(long);
  const [aside] = reach(wide);
  return tail > -AXLE.off * tip && aside > -AXLE.off * tip && tail < AXLE.tail * tip;
}

/** Through its origin and along the axis that is Y in Blender. */
function ownAxis(part: THREE.Object3D, model: THREE.Object3D): Axis {
  return { at: part.position.clone(), along: fromDriver(new THREE.Vector3(0, 0, 1).applyQuaternion(part.quaternion), part, model) };
}

function straighten(axis: Axis, along: THREE.Vector3, part: THREE.Object3D, model: THREE.Object3D): void {
  if (Math.abs(axis.along.dot(along)) < FITS) axis.along.copy(fromDriver(along, part, model));
}

/** The one of both ways along an axis that leads away from the driver. */
function fromDriver(along: THREE.Vector3, part: THREE.Object3D, model: THREE.Object3D): THREE.Vector3 {
  const way = along.clone().transformDirection(part.parent!.matrixWorld).transformDirection(new THREE.Matrix4().copy(model.matrixWorld).invert());
  return way.dot(TO_DRIVER) > 0 ? along.negate() : along;
}

/** How far a place is from a line, both in the same frame. */
const beside = (place: THREE.Vector3, at: THREE.Vector3, along: THREE.Vector3): number => new THREE.Vector3().subVectors(place, at).cross(along).length();

/** Every corner of a part and of what hangs on it, in the frame that it hangs in. */
function corners(part: THREE.Object3D): THREE.Vector3[] {
  const list: THREE.Vector3[] = [];
  part.parent!.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(part.parent!.matrixWorld).invert();
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    const into = new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld);
    for (let k = 0; k < at.count; k++) list.push(new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
  });
  return list;
}

/**
 * The middle of the smallest ball around points. For a steering wheel that is the middle of its rim, even if it is flat at the bottom: all else is inside. The
 * middle steps towards whichever point is furthest, less and less far.
 */
function middleOf(points: readonly THREE.Vector3[]): THREE.Vector3 {
  const middle = points[0]!.clone();
  for (let step = 2; step < 300; step++) {
    let [furthest, most] = [middle, 0];
    for (const p of points) {
      const r = p.distanceToSquared(middle);
      if (r > most) [furthest, most] = [p, r];
    }
    middle.lerp(furthest, 1 / step);
  }
  return middle;
}

/** A direction, and how far points are from their middle along it, on average. */
interface Reach { along: THREE.Vector3; far: number }

/** The directions at right angles to each other in which points reach furthest, less far and least. */
function spread(points: readonly THREE.Vector3[]): { long: Reach; wide: Reach; thin: Reach } {
  const mean = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
  const off = points.map((p) => p.clone().sub(mean).toArray());
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => off.reduce((sum, d) => sum + d[i]! * d[j]!, 0) / points.length));
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  // Two axes at a time are turned until the points do not lean from one to the other any more (Jacobi's method). A few rounds are plenty.
  for (let round = 0; round < 8; round++) {
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
      const angle = Math.atan2(2 * m[i]![j]!, m[i]![i]! - m[j]![j]!) / 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let k = 0; k < 3; k++) [m[i]![k], m[j]![k]] = [c * m[i]![k]! + s * m[j]![k]!, c * m[j]![k]! - s * m[i]![k]!];
      for (let k = 0; k < 3; k++) [m[k]![i], m[k]![j]] = [c * m[k]![i]! + s * m[k]![j]!, c * m[k]![j]! - s * m[k]![i]!];
      const [a, b] = [axes[i]!.clone(), axes[j]!.clone()];
      axes[i]!.copy(a).multiplyScalar(c).addScaledVector(b, s);
      axes[j]!.copy(b).multiplyScalar(c).addScaledVector(a, -s);
    }
  }
  const [long, wide, thin] = axes.map((along, i) => ({ along, far: Math.sqrt(Math.max(0, m[i]![i]!)) })).sort((a, b) => b.far - a.far);
  return { long: long!, wide: wide!, thin: thin! };
}
