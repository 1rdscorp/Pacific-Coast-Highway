/**
 * Finds out more exactly than three.js what is out of view and need not be drawn. By itself three.js goes by a ball around each
 * mesh. That is a poor fit for a flat piece of land and useless for copies of a sign that stand along the whole road: such a ball is
 * always in view. Every mesh left out saves a draw call in the main view, one more in a mirror, and one in each slice of the sun's shadows.
 */
import * as THREE from 'three';

interface Near { eye: THREE.Vector3; reach: number }
/** While a mirror of the truck is painted: where it hangs, and how far it shows anything but the land, metres. */
let mirror: Near | null = null;

export function paintingMirror(near: Near | null): void {
  mirror = near;
}

/** Tells whether fog hides a box in the scene. Fog is the same for all cameras: those of the mirrors are close to the driver's eyes. */
let inFog: ((box: THREE.Box3) => boolean) | null = null;

export function hideInFog(hides: typeof inFog): void {
  inFog = hides;
}

/** Draws a mesh only while this box, in the mesh's own frame, is in view. `further` is how many times further than other things a mirror shows it. */
export function cullByBox(mesh: THREE.Mesh, box: THREE.Box3, further = 1): void {
  mesh.intersectsFrustum = (view) => {
    placed.copy(box).applyMatrix4(mesh.matrixWorld);
    return (!mirror || placed.distanceToPoint(mirror.eye) < mirror.reach * further) && view.intersectsBox(placed) && !inFog?.(placed);
  };
}

/** Places of the copies that a mesh draws: x, y and z start at `first` and then at every `step` numbers. */
interface Copies { places: ArrayLike<number>; first: number; step: number; count: number }

/**
 * Draws copies of a model only while at least one of them is in view. `radius` reaches from the origin of a copy to its furthest corner,
 * metres. The mesh as a whole may be moved, but not turned. `near` is for copies that disappear by themselves with distance.
 */
export function cullByCopies(mesh: THREE.Mesh, copies: () => Copies, radius: () => number, near: Near = ANYWHERE): void {
  mesh.intersectsFrustum = (view) => {
    const { places, first, step, count } = copies();
    const { elements: moved } = mesh.matrixWorld;
    const { eye, reach } = mirror && mirror.reach < near.reach ? mirror : near;
    ball.radius = radius();
    for (let k = 0, o = first; k < count; k++, o += step) {
      ball.center.set(places[o]! + moved[12]!, places[o + 1]! + moved[13]!, places[o + 2]! + moved[14]!);
      if (ball.center.distanceToSquared(eye) < reach * reach && view.intersectsSphere(ball)) return true;
    }
    return false;
  };
}

/** For three.js's own kind of copies, whose places are the last column of a matrix each. */
export const instances = (mesh: THREE.InstancedMesh) => (): Copies => ({ places: mesh.instanceMatrix.array, first: 12, step: 16, count: mesh.count });

const ANYWHERE: Near = { eye: new THREE.Vector3(), reach: Infinity };
const placed = new THREE.Box3();
const ball = new THREE.Sphere();
