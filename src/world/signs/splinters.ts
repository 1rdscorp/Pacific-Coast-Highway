/** The broken end of a timber post. */
import * as THREE from 'three';
import { random } from '../../core/math';

/** Rows of splinters across the post, and how long the longest are, metres. */
const ROWS = 5;
const LONGEST = 0.1;
/** They reach this far down over the sound wood, so that no light shows through the joint, metres. */
const OVERLAP = 0.01;
/** Freshly torn wood is this much brighter than the weathered outside of the post: red, green, blue. */
const TORN = [2.3, 2.1, 1.8];
const WEATHERED = [1, 1, 1];

/** Uneven splinters that stand on y = 0 and fill a square `width` metres wide. The colours go on top of the post's own. */
export function splinters(width: number): THREE.BufferGeometry {
  const rnd = random(4);
  const n = ROWS + 1;
  // wood tears along its grain: long splinters beside short ones, longer towards one side
  const heights = Array.from({ length: n * n }, (_, k) => LONGEST * (0.12 + 0.3 * ((k % n) / ROWS) + 0.58 * rnd() ** 2));
  const corner = (i: number, j: number): number[] => [(i / ROWS - 0.5) * width, heights[j * n + i]!, (j / ROWS - 0.5) * width];
  const foot = ([x, , z]: number[]): number[] => [x!, -OVERLAP, z!];
  const position: number[] = [];
  const colour: number[] = [];
  const quad = (tint: number[], a: number[], b: number[], c: number[], d: number[]): void => {
    for (const p of [a, b, c, a, c, d]) {
      position.push(...p);
      colour.push(...tint);
    }
  };
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < ROWS; i++) quad(TORN, corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j));
    // the four sides are still the outside of the post
    const side = (a: number[], b: number[]): void => quad(WEATHERED, foot(a), foot(b), b, a);
    side(corner(j, ROWS), corner(j + 1, ROWS));
    side(corner(j + 1, 0), corner(j, 0));
    side(corner(ROWS, j + 1), corner(ROWS, j));
    side(corner(0, j), corner(0, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colour), 3));
  g.computeVertexNormals();
  return g;
}
