/**
 * Finds out how a picture has to lie on a flat piece of a model, so that nobody needs to make a UV map for it: along the edges of the
 * piece, the right way up and the right way round for a driver who looks ahead. It may lean, be turned towards the driver, have round corners and
 * be a thin box.
 */
import * as THREE from 'three';
import { facing, TO_DRIVER } from '../faces';

export interface Flat {
  /** Along its lower and its left edge, metres. */
  width: number;
  height: number;
  /** Where each corner lies on the picture: 0, 0 is its lower left, 1, 1 its upper right. One list for every list of corners. */
  uv: number[][];
}

/** Corners of a mesh in the frame of the vehicle (x to its left, y up, z ahead), and its triangles as numbers of corners. */
export interface Shape { corners: readonly THREE.Vector3[]; triangles: ArrayLike<number> }

/** A little less waste of space is no reason to turn a picture that would lie level. */
const RATHER_LEVEL = 0.995;
/** Cosine of the angle by which a triangle may be turned away from the front of the piece and still belong to it: 45 degrees. */
const SAME_WAY = 0.7;

export function lieFlat(shapes: readonly Shape[]): Flat {
  // towards the driver, whichever way round the triangles were made
  const ways = shapes.flatMap(({ corners, triangles }) => Array.from({ length: triangles.length / 3 }, (_, k) => {
    const way = facing([0, 1, 2].map((i) => corners[triangles[3 * k + i]!]!));
    return way.dot(TO_DRIVER) < 0 ? way.negate() : way;
  }));
  const all = (list: readonly THREE.Vector3[]) => list.reduce((sum, way) => sum.add(way), new THREE.Vector3()).normalize();
  const rough = all(ways);
  const front = all(ways.filter((way) => way.dot(rough) >= SAME_WAY * way.length())); // without the narrow sides of a box
  // the driver's right is -x; right, up and front stand at right angles to each other
  const right = new THREE.Vector3(-1, 0, 0).addScaledVector(front, front.x).normalize();
  const up = new THREE.Vector3().crossVectors(front, right);
  const points = shapes.map(({ corners }) => corners.map((p) => new THREE.Vector2(p.dot(right), p.dot(up))));

  // the smallest frame round all of it has one edge of the shape on it
  const frame = (angle: number) => {
    const [x, y] = [new THREE.Vector2(Math.cos(angle), Math.sin(angle)), new THREE.Vector2(-Math.sin(angle), Math.cos(angle))];
    const [across, along] = [x, y].map((axis) => points.flatMap((list) => list.map((p) => p.dot(axis))));
    const [x0, y0] = [Math.min(...across!), Math.min(...along!)];
    return { x, y, x0, y0, width: Math.max(...across!) - x0, height: Math.max(...along!) - y0 };
  };
  let best = frame(0);
  shapes.forEach(({ triangles }, i) => {
    for (let k = 0; k < triangles.length; k++) {
      const [a, b] = [points[i]![triangles[k]!]!, points[i]![triangles[k % 3 === 2 ? k - 2 : k + 1]!]!];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const other = frame(angle - (Math.PI / 2) * Math.round(angle / (Math.PI / 2))); // no more than an eighth of a turn from level
      if (other.width * other.height < best.width * best.height * RATHER_LEVEL) best = other;
    }
  });
  const { x, y, x0, y0, width, height } = best;
  return { width, height, uv: points.map((list) => list.flatMap((p) => [(p.dot(x) - x0) / width, (p.dot(y) - y0) / height])) };
}
