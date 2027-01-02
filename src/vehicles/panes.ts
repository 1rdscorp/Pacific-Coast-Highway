/**
 * The windows of a cabin, as their model has them. Rain has to know where they are: it runs down the windshield another way than down the doors, wipers follow the
 * bend of the glass, and no drop may fall through the roof. All places are in the frame of the model: x to the left, y up, z ahead, metres.
 */
import * as THREE from 'three';
import { isGlass } from '../assets/fromBlender';
import { facing } from './faces';

/** Glass no further than this from the cabin is one of its windows, and not the cover of a lamp, metres. */
const WINDOW = 0.1;
/** A window faces ahead, or back, if so much of the way out of it leads there. The rest is on the sides, or in the roof. */
const AHEAD = 0.22;
const ASIDE = 0.5;
/** The bend of a pane is measured at places so far apart, metres, and the grid of these places reaches so far beyond its edges: to the axles of the wipers. */
const STEP = 0.05;
const RIM = 0.2;

export type Side = 'front' | 'back' | 'left' | 'right' | 'top';

/** The windows of a cabin as triangles, corner after corner. */
export function windowsOf(model: THREE.Object3D, cabin: THREE.Object3D): THREE.Vector3[] {
  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const near = new THREE.Box3().setFromObject(cabin).expandByScalar(WINDOW);
  const panes: THREE.Vector3[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !isGlass(o.material as THREE.Material)) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    const [at, index] = [geometry.getAttribute('position'), geometry.getIndex()];
    for (let k = 0; k < (index ?? at).count; k += 3) {
      const triangle = [k, k + 1, k + 2].map((c) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(c) : c).applyMatrix4(o.matrixWorld));
      if (new THREE.Box3().setFromPoints(triangle).intersectsBox(near)) panes.push(...triangle.map((p) => p.applyMatrix4(toModel)));
    }
  });
  return panes;
}

/** All the glass on one side of a cabin, as if it had been rolled out flat. */
export class Pane {
  /** Its middle, and three ways one metre long: to the left on it, for whoever looks out through it, up on it, and out of it. */
  readonly middle = new THREE.Vector3();
  readonly u = new THREE.Vector3();
  readonly v = new THREE.Vector3();
  readonly out = new THREE.Vector3();
  /** Its size: from its middle to each side and up and down, metres, and square metres. */
  readonly low = new THREE.Vector2(Infinity, Infinity);
  readonly high = new THREE.Vector2(-Infinity, -Infinity);
  area = 0;
  /** How far its innermost and its outermost place are from the flat sheet through its middle, metres. */
  readonly bulge: [number, number] = [Infinity, -Infinity];
  /** Its triangles on the flat sheet: u, v, and metres out of it, corner after corner. */
  private readonly flat: THREE.Vector3[];
  private heights: { list: Float32Array; columns: number; rows: number } | null = null;

  constructor(readonly side: Side, readonly corners: readonly THREE.Vector3[]) {
    const { middle, u, v, out } = this;
    for (let k = 0; k < corners.length; k += 3) {
      const way = facing(corners.slice(k, k + 3));
      const area = way.length() / 2;
      this.area += area;
      out.add(way);
      for (let i = 0; i < 3; i++) middle.addScaledVector(corners[k + i]!, area / 3);
    }
    middle.divideScalar(this.area || 1);
    out.normalize();
    v.set(0, 1, 0).addScaledVector(out, -out.y).normalize();
    if (Math.abs(out.y) > 0.999) v.set(0, 0, 1); // glass in the roof
    u.crossVectors(v, out);
    this.flat = corners.map((p) => this.onSheet(p));
    for (const { x, y, z } of this.flat) {
      this.low.set(Math.min(this.low.x, x), Math.min(this.low.y, y));
      this.high.set(Math.max(this.high.x, x), Math.max(this.high.y, y));
      this.bulge[0] = Math.min(this.bulge[0], z);
      this.bulge[1] = Math.max(this.bulge[1], z);
    }
  }

  /** From a place in the model to u, v, and metres out of the flat sheet. */
  onSheet(p: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
    const { middle, u, v, out } = this;
    const [x, y, z] = [p.x - middle.x, p.y - middle.y, p.z - middle.z];
    return into.set(x * u.x + y * u.y + z * u.z, x * v.x + y * v.y + z * v.z, x * out.x + y * out.y + z * out.z);
  }

  /** The way back. */
  inModel(a: number, b: number, off: number, into: THREE.Vector3): THREE.Vector3 {
    return into.copy(this.middle).addScaledVector(this.u, a).addScaledVector(this.v, b).addScaledVector(this.out, off);
  }

  /** Whether there is glass at a place on the sheet. */
  has(a: number, b: number): boolean {
    for (let k = 0; k < this.flat.length; k += 3) if (weights(this.flat, k, a, b)) return true;
    return false;
  }

  /** How far the glass is from the flat sheet there, metres. Beside the glass it goes on as at its edge. */
  height(a: number, b: number): number {
    const { list, columns, rows } = (this.heights ??= this.measure());
    const x = Math.min(Math.max((a - this.low.x + RIM) / STEP, 0), columns - 1.001);
    const y = Math.min(Math.max((b - this.low.y + RIM) / STEP, 0), rows - 1.001);
    const i = Math.floor(x), j = Math.floor(y); // no lists of two: wipers ask for thousands of places in a frame
    const s = x - i, t = y - j, k = j * columns + i;
    return (list[k]! * (1 - s) + list[k + 1]! * s) * (1 - t) + (list[k + columns]! * (1 - s) + list[k + columns + 1]! * s) * t;
  }

  /** The heights on a grid. What lies beside the glass is a straight continuation of the two places before. */
  private measure(): { list: Float32Array; columns: number; rows: number } {
    const { low, high, flat } = this;
    const [columns, rows] = [high.x - low.x, high.y - low.y].map((size) => Math.ceil((size + 2 * RIM) / STEP) + 2) as [number, number];
    const list = new Float32Array(columns * rows).fill(NaN);
    for (let k = 0; k < flat.length; k += 3) {
      const [a, b, c] = [flat[k]!, flat[k + 1]!, flat[k + 2]!];
      const span = (axis: 'x' | 'y', from: number): [number, number] => {
        const all = [a[axis], b[axis], c[axis]].map((v) => (v - from + RIM) / STEP);
        return [Math.ceil(Math.min(...all)), Math.floor(Math.max(...all))];
      };
      const [i0, i1] = span('x', low.x);
      const [j0, j1] = span('y', low.y);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const share = weights(flat, k, low.x - RIM + i * STEP, low.y - RIM + j * STEP);
          if (share) list[j * columns + i] = share[0] * a.z + share[1] * b.z + share[2] * c.z;
        }
      }
    }
    // along the rows first, because glass is mostly bent from one side to the other
    const goOn = (count: number, at: (k: number) => number): void => {
      const known = Array.from({ length: count }, (_, k) => k).filter((k) => !Number.isNaN(list[at(k)]!));
      if (known.length < 2) return;
      const [first, last] = [known[0]!, known.at(-1)!];
      const [before, after] = [list[at(first + 1)]! - list[at(first)]!, list[at(last)]! - list[at(last - 1)]!].map((step) => (Number.isNaN(step) ? 0 : step));
      for (let k = first - 1; k >= 0; k--) list[at(k)] = list[at(k + 1)]! - before!;
      for (let k = last + 1; k < count; k++) list[at(k)] = list[at(k - 1)]! + after!;
      for (let k = first; k <= last; k++) if (Number.isNaN(list[at(k)]!)) list[at(k)] = list[at(k - 1)]!; // a gap between two windows
    };
    for (let j = 0; j < rows; j++) goOn(columns, (i) => j * columns + i);
    for (let i = 0; i < columns; i++) goOn(rows, (j) => j * columns + i);
    for (let k = 0; k < list.length; k++) if (Number.isNaN(list[k]!)) list[k] = 0;
    return { list, columns, rows };
  }
}

/** The shares of the three corners of a triangle at a place, or null if that is outside. */
function weights(flat: readonly THREE.Vector3[], k: number, x: number, y: number): [number, number, number] | null {
  const [a, b, c] = [flat[k]!, flat[k + 1]!, flat[k + 2]!];
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (Math.abs(area) < 1e-10) return null;
  const s = ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) / area;
  const t = ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) / area;
  return s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6 ? [s, t, 1 - s - t] : null;
}

/** The windows sorted by the side on which they are. `eyes` are those of the driver, by which one knows the outside of the glass. */
export function panesOf(corners: readonly THREE.Vector3[], eyes: THREE.Vector3): Pane[] {
  const sorted = new Map<Side, THREE.Vector3[]>();
  for (let k = 0; k < corners.length; k += 3) {
    const triangle = corners.slice(k, k + 3);
    const way = facing(triangle).normalize();
    if (way.dot(triangle[0]!.clone().sub(eyes)) < 0) {
      triangle.reverse();
      way.negate();
    }
    const side: Side = way.z > AHEAD ? 'front' : way.z < -AHEAD ? 'back' : way.x > ASIDE ? 'left' : way.x < -ASIDE ? 'right' : 'top';
    if (!sorted.has(side)) sorted.set(side, []);
    sorted.get(side)!.push(...triangle);
  }
  return [...sorted].map(([side, list]) => new Pane(side, list));
}
