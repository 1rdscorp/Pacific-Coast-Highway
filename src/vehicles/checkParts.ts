/**
 * Mistakes in single parts of a model that are easily made in Blender and hard to find in the game. Each check gives a sentence for the player, or null. The
 * model has to be in its own place: what is ahead of its origin is ahead in the world.
 */
import * as THREE from 'three';
import { GAUGES } from '../config/gauges';
import { hasAxle } from './axes';
import type { ModelPlan } from './checkModel';
import { boxAround, objectsIn, quoted } from './objects';

/** Half of a body is at least so long, as a share of the vehicle, and so wide, and ends this close to its middle. Its twin is no further off than that, metres. */
const HALF = { long: 0.15, wide: 0.2, close: 0.02 };
/**
 * Ways to look at the road from the driver's seat, radians to the left and down. The view is blocked if there is something solid in this many of them, nearer
 * than so many metres.
 */
const LOOKS = [[0, 0], [0, 0.06], [0.12, 0.03], [-0.12, 0.03], [-0.25, 0.03]] as const;
const BLOCKED = { looks: 3, near: 1.5 };
/**
 * A shape is bent if two edges that belong at right angles are off by more than this (cosine), and an object is stretched if one side of it is by this share
 * longer than another.
 */
const BENT = 0.02;
const STRETCHED = 1.02;
/** More than this slows the game down on many computers. The document asks for a third of it. */
const HEAVY = { triangles: 500_000, pieces: 500 };

/** With a Mirror modifier that was not applied only one half arrives. It ends in the middle, and the other side has nothing like it. */
export function halfThere(model: THREE.Object3D, { what, length }: ModelPlan): string | null {
  const boxes = objectsIn(model).map((visible) => ({ object: visible.object, box: boxAround(visible) }));
  const near = (a: number, b: number) => Math.abs(a - b) < HALF.close;
  const half = boxes.find(({ box: { min, max } }) => {
    if (max.z - min.z < HALF.long * length || max.x - min.x < HALF.wide || !(near(min.x, 0) || near(max.x, 0))) return false;
    return !boxes.some(({ box }) => near(box.min.x, -max.x) && near(box.max.x, -min.x) && near(box.min.z, min.z) && near(box.max.z, max.z));
  });
  return half ? `Only one half of ${quoted(half.object)} has arrived with your ${what} model. If a Mirror modifier makes the other one, tick Apply Modifiers when you export (Data, Mesh).` : null;
}

/** The windshield is not see-through, or the dashboard is higher than the driver's eyes. */
export function hidesRoad(model: THREE.Object3D, { what, eyes }: ModelPlan): string | null {
  if (!eyes) return null;
  const objects = objectsIn(model);
  const solid = objects.flatMap(({ pieces }) => pieces.filter(({ material }) => !material.transparent));
  const ray = new THREE.Raycaster(new THREE.Vector3(...(eyes as [number, number, number])), undefined, 0, BLOCKED.near);
  const seen = LOOKS.flatMap(([left, down]) => {
    ray.ray.direction.set(Math.sin(left) * Math.cos(down), -Math.sin(down), Math.cos(left) * Math.cos(down));
    return ray.intersectObjects(solid, false).slice(0, 1);
  });
  if (seen.length < BLOCKED.looks) return null;
  const { object } = objects.find(({ pieces }) => pieces.includes(seen[0]!.object as (typeof pieces)[0]))!;
  return `From the driver's seat ${quoted(object)} hides the road. If it is glass, give its material an Alpha below 1. If not, move it, or move the driver's eyes: `
    + `views.driver under ${what === 'car' ? 'sedan' : 'truck'} in src/config/physics.ts.`;
}

/** Whatever hangs at an angle on an object that is stretched in one direction is bent, and the file cannot even say how it looked in Blender. */
export function bent(model: THREE.Object3D): string | null {
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const victim = objectsIn(model).find(({ object }) => {
    object.matrixWorld.extractBasis(x, y, z);
    for (const v of [x, y, z]) v.normalize();
    return Math.max(Math.abs(x.dot(y)), Math.abs(y.dot(z)), Math.abs(z.dot(x))) > BENT;
  })?.object;
  let to = victim?.parent;
  while (to && Math.max(...to.scale.toArray().map(Math.abs)) < STRETCHED * Math.min(...to.scale.toArray().map(Math.abs))) to = to.parent;
  if (!victim || !to) return null;
  return `${quoted(to)} is stretched, and that bends what hangs on it, such as ${quoted(victim)}. Select ${quoted(to)} in Blender, apply its scale (Ctrl+A, Scale), and export again.`;
}

/** Only its maker knows where a needle turns: the game goes by its origin. */
export function withoutAxle(model: THREE.Object3D): string | null {
  const needles = Object.keys({ ...GAUGES.car, ...GAUGES.truck }).flatMap((name) => model.getObjectByName(name) ?? []);
  const needle = needles.find((o) => !hasAxle(o));
  if (!needle) return null;
  return `The origin of ${quoted(needle)} is not at its axle, so it cannot turn. In Blender select the dial, Shift+S, Cursor to Selected, then the needle, Object, Set Origin, Origin to 3D Cursor.`;
}

export function tooMuch(model: THREE.Object3D, { what }: ModelPlan): string | null {
  const pieces = objectsIn(model).flatMap((o) => o.pieces);
  const triangles = pieces.reduce((sum, { geometry }) => sum + (geometry.getIndex() ?? geometry.getAttribute('position')).count / 3, 0);
  const many = (count: number) => count.toLocaleString('en-US');
  if (triangles > HEAVY.triangles) {
    return `Your ${what} model has ${many(Math.round(triangles / 1000) * 1000)} triangles. More than ${many(HEAVY.triangles)} make the game slow on many computers. A Decimate modifier takes some away.`;
  }
  if (pieces.length > HEAVY.pieces) return `Your ${what} model consists of ${many(pieces.length)} pieces, which makes the game slow on many computers. Join what has the same material and does not move (Ctrl+J).`;
  return null;
}
