/**
 * Draws all vehicles of traffic in one go: one of these for what is solid, and one for the windows near by.
 *
 * Which of them are in view, and in which level of detail, is another question for every picture: the main view, each slice of the sun's shadows, each mirror. The BatchedMesh of three.js answers it with a
 * list that it sends to the graphics card for each. Here a vehicle has the same number in all of them, its row in the page (trafficPage.ts), and one that is out of view is drawn with 0 triangles. So
 * nothing at all is sent for a picture.
 *
 * Firefox cannot draw many things with one call (WEBGL_multi_draw). There three.js makes a call for each, and what is out of view must not cost one: so there a list of rows goes along (ROW_GLSL).
 */
import * as THREE from 'three';
import type { ShapeStore } from './ShapeStore';
import { ROWS } from './trafficPage';

/** A picture of the world shows vehicles in its own way. */
export type Picture = 'main' | 'mirror' | 'shadow';
/** No shape. */
export const NONE = -1;

/** For browsers that cannot draw many things with one call: which row the thing is that is drawn now. */
const rowsInView = { value: new Int32Array(ROWS) };
export const rowUniforms = { trafficRows: rowsInView };
export const ROW_GLSL = /* glsl */ `
#ifdef GL_ANGLE_multi_draw
  #define trafficRow gl_DrawID
#else
  uniform int _gl_DrawID;
  uniform int trafficRows[${ROWS}];
  #define trafficRow trafficRows[_gl_DrawID]
#endif
`;

export class TrafficBatch extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  /** three.js draws whatever says so with these lists: where the numbers of the corners begin, bytes, and how many there are. It looks at nothing else of a BatchedMesh. */
  readonly isBatchedMesh = true;
  readonly _multiDrawStarts = new Int32Array(ROWS);
  readonly _multiDrawCounts = new Int32Array(ROWS);
  readonly _multiDrawInstances = null;
  readonly _colorsTexture = null;
  _multiDrawCount = 0;
  /** The shape of every row in each kind of picture, or NONE. */
  readonly shows: Readonly<Record<Picture, Int16Array>> = { main: new Int16Array(ROWS), mirror: new Int16Array(ROWS), shadow: new Int16Array(ROWS) };
  /** So many rows are in use. */
  rows = 0;
  /** The camera of the main view. Whatever else three.js paints with is that of a mirror. */
  eye: THREE.Camera | null = null;

  /** `balls` are middle and radius of the vehicle in each row, in the scene. `together` tells whether the browser can draw them with one call. */
  constructor(private readonly store: ShapeStore, material: THREE.Material, private readonly balls: Float32Array, private readonly together: boolean) {
    super(store.geometry, material);
    this.matrixAutoUpdate = false;
  }

  /** three.js asks this for every picture, without telling which one it is. Windows are none of its business while everybody is far away. */
  override intersectsFrustum(view: THREE.Frustum): boolean {
    const { main, mirror, shadow } = this.shows;
    for (let row = 0; row < this.rows; row++) if ((main[row] !== NONE || mirror[row] !== NONE || shadow[row] !== NONE) && this.inside(view, row)) return true;
    return false;
  }

  private inside(view: THREE.Frustum, row: number): boolean {
    ball.center.fromArray(this.balls, 4 * row);
    ball.radius = this.balls[4 * row + 3]!;
    return view.intersectsSphere(ball);
  }

  override onBeforeRender = (_gl: unknown, _scene: unknown, camera: THREE.Camera): void => this.list(camera, camera === this.eye ? 'main' : 'mirror');
  override onBeforeShadow = (_gl: unknown, _thing: unknown, _camera: unknown, light: THREE.Camera): void => this.list(light, 'shadow');

  /** Fills the lists for the picture that comes next. */
  private list(camera: THREE.Camera, picture: Picture): void {
    const { _multiDrawStarts: starts, _multiDrawCounts: counts, store: { shapes }, together } = this;
    const shows = this.shows[picture];
    toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    seen.setFromProjectionMatrix(toPicture, camera.coordinateSystem, (camera as THREE.PerspectiveCamera).reversedDepth);
    let many = 0;
    for (let row = 0; row < this.rows; row++) {
      const shape = shows[row] === NONE || !this.inside(seen, row) ? null : shapes[shows[row]!]!;
      if (!shape && !together) continue;
      const k = together ? row : many;
      starts[k] = shape ? shape.start * BYTES : 0;
      counts[k] = shape ? shape.count : 0;
      if (!together) rowsInView.value[k] = row;
      if (shape) many = k + 1;
    }
    this._multiDrawCount = many;
  }

  /** Nobody asks what a ray hits here. */
  override raycast(): void {}
}

/** Of one number of a corner. */
const BYTES = Uint32Array.BYTES_PER_ELEMENT;
const ball = new THREE.Sphere();
const seen = new THREE.Frustum();
const toPicture = new THREE.Matrix4();
