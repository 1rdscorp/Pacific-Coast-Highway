/** What there is of a thing in the picture of a camera if nothing is in the way. `toPicture` leads from the frame of the thing to the picture. */
import * as THREE from 'three';

/**
 * How much of the picture a mesh would fill: 0 to 1, or more where it lies behind itself. This looks at every triangle, which is far too slow for every
 * frame. It is for finding out once about things that never move for that camera, such as a vehicle in its own mirrors.
 */
export function couldSee(camera: THREE.PerspectiveCamera, mesh: THREE.Mesh): number {
  const { geometry, material } = mesh;
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const solid = (material as THREE.Material).side === THREE.FrontSide;
  toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  let sum = 0;
  for (let k = 0; k < (index ?? at).count; k += 3) {
    corners.forEach((p, i) => {
      const c = index ? index.getX(k + i) : k + i;
      p.set(at.getX(c), at.getY(c), at.getZ(c), 1).applyMatrix4(toView); // w is how far ahead of the camera it is
    });
    if (SIDES.some((beyond) => corners.every(beyond))) continue;
    const twice = areaOf(ahead(corners, camera.near));
    sum += solid ? Math.max(0, twice) : Math.abs(twice);
  }
  return sum / 8; // that was twice their area, and the picture is 2 x 2
}

/**
 * Whether anything may be in the picture of many shapes that have so many `corners` each, one after the other in the list. A shape is not in it if all of
 * its corners are beyond the same side, or behind the camera.
 */
export function inSight(list: readonly THREE.Vector3[], corners: number, toPicture: THREE.Matrix4): boolean {
  for (let k = 0; k < list.length; k += corners) {
    let same = ~0;
    for (let i = k; same && i < k + corners; i++) {
      const { x, y, z } = list[i]!;
      same &= sidesOf(point.set(x, y, z, 1).applyMatrix4(toPicture));
    }
    if (!same) return true;
  }
  return false;
}

/** The sides that a corner is beyond, as bits. */
const sidesOf = (p: THREE.Vector4): number => SIDES.reduce((bits, beyond, i) => bits | (Number(beyond(p)) << i), Number(p.w <= 0) << SIDES.length);

/** How much of the width of a box is in a picture and not beside it: 0 to 1, and 0 if all of it is above, below or behind. */
export function inPicture({ min, max }: THREE.Box3, toPicture: THREE.Matrix4): number {
  box.forEach((p, i) => p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(toPicture));
  if (SIDES.some((beyond) => box.every(beyond)) || box.some(({ w }) => w <= 0)) return 0;
  const across = box.map(({ x, w }) => x / w);
  const [from, to] = [Math.min(...across), Math.max(...across)];
  return Math.max(0, within(to) - within(from)) / (to - from);
}

/** What is left of a triangle when everything nearer to the camera than `near` is cut off. */
function ahead(shape: readonly THREE.Vector4[], near: number): readonly THREE.Vector4[] {
  if (shape.every(({ w }) => w >= near)) return shape;
  return shape.flatMap((p, k) => {
    const q = shape[(k + 1) % shape.length]!;
    const cut = p.w >= near !== q.w >= near ? [p.clone().lerp(q, (near - p.w) / (q.w - p.w))] : [];
    return p.w >= near ? [p, ...cut] : cut;
  });
}

/** Twice the area that a flat shape covers inside the picture, more or less. Below 0 if it turns its back. */
function areaOf(shape: readonly THREE.Vector4[]): number {
  const [x, y] = [shape.map((p) => within(p.x / p.w)), shape.map((p) => within(p.y / p.w))];
  return shape.reduce((sum, _, k) => {
    const next = (k + 1) % shape.length;
    return sum + x[k]! * y[next]! - x[next]! * y[k]!;
  }, 0);
}

/** Tell whether a corner is beyond one side of the picture. */
const SIDES: readonly ((p: THREE.Vector4) => boolean)[] = [(p) => p.x < -p.w, (p) => p.x > p.w, (p) => p.y < -p.w, (p) => p.y > p.w];
const within = (v: number): number => Math.max(-1, Math.min(1, v));
const corners = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
const point = new THREE.Vector4();
const box = Array.from({ length: 8 }, () => new THREE.Vector4());
const toView = new THREE.Matrix4();
