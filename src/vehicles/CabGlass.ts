/** The windows of a cabin with their wipers, and the walls that keep the rain out. In the frame of the model. */
import * as THREE from 'three';
import type { WiperSettings } from '../config/wipers';
import { panesOf, windowsOf, type Pane, type Side } from './panes';
import { Wipers } from './Wipers';

/** The walls stand so far outside of everything that is in the cabin, metres. */
const CLEAR = 0.02;
/** Smaller windows than this say nothing about the shape of the cabin, square metres. */
const SMALL = 0.15;
/** Six walls of a box, and one more for the windows on each side. */
export const WALLS = 10;

export class CabGlass {
  /** One for every side that has windows. */
  readonly panes: readonly Pane[];
  readonly wipers: Wipers | null;
  /** The eight corners of a box around all windows, and in a cabin that is open to the sky around all of that as well. */
  readonly box: readonly THREE.Vector3[];
  /** A place is inside if it is behind all of these: the way out of each, and how far out it stands. None if the cabin is open: the rain falls into it. */
  readonly walls: readonly THREE.Vector4[];

  static of(model: THREE.Object3D, cabin: THREE.Object3D, eyes: THREE.Vector3, wipers?: WiperSettings, open = false): CabGlass | null {
    const corners = windowsOf(model, cabin);
    return corners.length ? new CabGlass(model, cabin, corners, eyes, open, wipers) : null;
  }

  private constructor(
    readonly model: THREE.Object3D, cabin: THREE.Object3D, readonly corners: readonly THREE.Vector3[], eyes: THREE.Vector3, open: boolean, wipers?: WiperSettings,
  ) {
    this.panes = panesOf(corners, eyes);
    const windows = new THREE.Box3().setFromPoints(corners as THREE.Vector3[]);
    const all = new THREE.Box3().setFromObject(cabin).applyMatrix4(new THREE.Matrix4().copy(model.matrixWorld).invert()).union(windows);
    const { min, max } = all;
    this.box = cornersOf(open ? all : windows);
    this.walls = open ? [] : [
      new THREE.Vector4(1, 0, 0, max.x + CLEAR), new THREE.Vector4(0, 1, 0, max.y + CLEAR), new THREE.Vector4(0, 0, 1, max.z + CLEAR),
      new THREE.Vector4(-1, 0, 0, CLEAR - min.x), new THREE.Vector4(0, -1, 0, CLEAR - min.y), new THREE.Vector4(0, 0, -1, CLEAR - min.z),
      ...this.panes.filter(({ area }) => area > SMALL).map(({ out, middle, bulge }) => new THREE.Vector4(out.x, out.y, out.z, out.dot(middle) + bulge[1] + CLEAR)),
    ].slice(0, WALLS);
    this.wipers = wipers ? Wipers.of(model, this.pane('front'), wipers) : null;
  }

  pane(side: Side): Pane | undefined {
    return this.panes.find((pane) => pane.side === side);
  }

  dispose(): void {
    this.wipers?.dispose();
  }
}

const cornersOf = ({ min, max }: THREE.Box3): THREE.Vector3[] =>
  Array.from({ length: 8 }, (_, k) => new THREE.Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z));
