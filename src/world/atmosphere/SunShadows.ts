/**
 * Shadows cast by the sun, crisp round the car and still there a few hundred metres away.
 *
 * One shadow picture cannot do both, so the view is cut into slices by distance and each slice gets a
 * picture of its own ("cascades"): the nearest covers little ground in fine detail, the last a lot of ground
 * coarsely. Each picture only ever moves by whole pixels of itself, otherwise shadow edges would crawl
 * as the car drives. The sun moves too, and turns the grid of these pixels round some point. That point goes along with the
 * camera: if it were the origin of the map, a kilometre away, the grid would race through the shadows and make their edges flicker.
 *
 * three.js has the shader for this (its SunLight), fixed at two slices. The slice fitting below is adapted
 * from its SunLightShadow class (MIT licence), for any number of slices and with a longer reach towards the
 * sun so that hills and bridge arches outside the view still cast shadows into it.
 */
import * as THREE from 'three';
import { shadowLook } from '../../render/shadowLook';
import { furthest } from '../rocks/farShadows';

export const SLICES = 3;
/** Where each slice ends, as a share of the shadow distance in the graphics settings. */
const SLICE_ENDS = [0.07, 0.28, 1];
/** Share of a slice over which it melts into the next one. */
const BLEND = 0.12;
/** Things this far towards the sun can still cast a shadow into view, metres. */
const CASTER_REACH = 1200;
/** The point around which the grid of pixels turns is moved when the camera is further away from it than this, metres. */
const LEASH = 64;
/** Moves the lookup off the surface to stop it shadowing itself: along its normal, in shadow-map pixels... */
const NORMAL_OFFSET = 1.6;
/** ...and towards the sun, metres. */
const DEPTH_OFFSET = 0.03;

/** Parts of LightShadow the renderer fills in or reads but the type definitions leave out. */
interface Internals {
  _viewportCount: number;
  _frameExtents: THREE.Vector2;
  _viewports: THREE.Vector4[];
  _updateMatrix(camera: THREE.Camera, matrix: THREE.Matrix4, frustum: THREE.Frustum, viewport: THREE.Vector4): void;
}

const many = <T>(count: number, make: () => T): T[] => Array.from({ length: count }, make);
const turn = new THREE.Matrix4();
const toLight = new THREE.Matrix4();
const down = new THREE.Vector3();
const up = new THREE.Vector3();
const centre = new THREE.Vector3();
/** The pivot as the sun sees it. */
const pivotSeen = new THREE.Vector3();
const nearCorners = many(4, () => new THREE.Vector3());
const farCorners = many(4, () => new THREE.Vector3());
const corners = many(8, () => new THREE.Vector3());

export class SunShadows extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isSunLightShadow = true;
  /** Per slice, read by the shader: start, end, where the blend starts (metres ahead), size of a pixel on the ground. */
  readonly _cascadeData = many(SLICES, () => new THREE.Vector4());
  /** What each picture covers: a ball round the slice, local coordinates. */
  private readonly balls = many(SLICES, () => new THREE.Sphere());
  private readonly cameras = many(SLICES, () => new THREE.OrthographicCamera());
  private readonly matrices = many(SLICES, () => new THREE.Matrix4());
  private readonly frusta = many(SLICES, () => new THREE.Frustum());
  /** The point around which the grids turn, and how far a line of each grid is from it, across and up as the sun sees them. */
  private readonly pivot = new THREE.Vector3(Infinity, 0, 0);
  private readonly grids = many(SLICES, () => new THREE.Vector2());

  constructor(mapSize: number, readonly distance: number) {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, distance));
    this.mapSize.set(mapSize, mapSize);
    this.normalBias = NORMAL_OFFSET;
    this.bias = -DEPTH_OFFSET / (CASTER_REACH + distance);
    const inner = this as unknown as Internals;
    inner._viewportCount = SLICES;
    inner._frameExtents.set(SLICES, 1); // the pictures sit side by side in one texture
    inner._viewports = many(SLICES, () => new THREE.Vector4());
    furthest.add(this.frusta[SLICES - 1]!);
  }

  /**
   * Makes the texture for the pictures, if there is none yet. three.js would do it by itself, with four bytes of colour beside every depth: as much again, and nobody ever looks at them.
   * One byte is the least that a graphics card takes.
   */
  reserve(gl: THREE.WebGLRenderer): void {
    const [width, height] = [this.mapSize.x * this.getFrameExtents().x, this.mapSize.y * this.getFrameExtents().y];
    if (this.map || Math.max(width, height) > gl.capabilities.maxTextureSize) return; // three.js knows what to do about too large ones
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depthTexture.compareFunction = gl.state.buffers.depth.getReversed() ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter;
    const map = new THREE.WebGLRenderTarget(width, height, { depthTexture, format: THREE.RedFormat });
    gl.initRenderTarget(map); // a mirror may ask for the shadows before any have been painted
    this.map = map;
  }

  getCamera(i = 0): THREE.OrthographicCamera { return this.cameras[i]!; }
  getMatrix(i = 0): THREE.Matrix4 { return this.matrices[i]!; }
  getFrustum(i = 0): THREE.Frustum { return this.frusta[i]!; }

  /** Called by the renderer before it draws the shadow pictures. */
  updateMatrices(light: THREE.Light, viewCamera?: THREE.Camera): void {
    if (!viewCamera) return;
    const view = viewCamera as THREE.PerspectiveCamera;
    const inner = this as unknown as Internals;
    // a small rim keeps the soft-edge samples from reading the neighbouring picture
    const rim = (Math.ceil(this.radius) + 1) / this.mapSize.x;
    const pixels = this.mapSize.x * (1 - 2 * rim);
    const near = view.near;
    const far = Math.min(this.distance, view.far);

    down.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    up.set(0, 1, 0);
    if (Math.abs(down.y) > 0.99) up.set(0, 0, 1);
    turn.lookAt(centre.set(0, 0, 0), down, up);
    toLight.copy(turn).transpose();
    pivotSeen.copy(this.pivot).applyMatrix4(toLight);
    const eye = up.setFromMatrixPosition(view.matrixWorld);
    if (!(eye.distanceTo(this.pivot) < LEASH)) this.movePivot(eye);
    toLight.multiply(view.matrixWorld);

    // corners of the view, seen from the sun
    const nearDepth = view.reversedDepth ? 1 : -1;
    let ceiling = -Infinity;
    for (let i = 0; i < 4; i++) {
      const a = nearCorners[i]!.set(i < 2 ? 1 : -1, i === 0 || i === 3 ? 1 : -1, nearDepth).applyMatrix4(view.projectionMatrixInverse);
      const b = farCorners[i]!.copy(a).multiplyScalar(far / near).applyMatrix4(toLight);
      a.applyMatrix4(toLight);
      ceiling = Math.max(ceiling, a.z, b.z);
    }
    ceiling += CASTER_REACH;

    let previousEnd = near;
    for (let i = 0; i < SLICES; i++) {
      const start = i === 0 ? near : this._cascadeData[i - 1]!.z; // overlap the blend zone of the slice before
      const end = Math.min(this.distance * SLICE_ENDS[i]!, far);
      const blendStart = end - BLEND * (end - previousEnd);
      previousEnd = end;

      const from = (start - near) / (far - near);
      const to = (end - near) / (far - near);
      centre.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        centre.add(corners[j * 2]!.lerpVectors(nearCorners[j]!, farCorners[j]!, from));
        centre.add(corners[j * 2 + 1]!.lerpVectors(nearCorners[j]!, farCorners[j]!, to));
      }
      centre.multiplyScalar(1 / 8);
      let radius = 0;
      for (const p of corners) radius = Math.max(radius, p.distanceTo(centre));
      // a ball round the slice keeps its size however the camera turns; rounding hides tiny errors
      radius = Math.ceil(radius * 16) / 16 / (1 - 1 / pixels);
      const floor = centre.z - radius;
      const pixel = (2 * radius) / pixels;
      this.balls[i]!.set(centre, radius - 2 * pixel).applyMatrix4(turn);
      const grid = this.grids[i]!;
      const onGrid = (at: number, line: number) => line + Math.round((at - line) / pixel) * pixel;
      centre.set(onGrid(centre.x, pivotSeen.x + (grid.x %= pixel)), onGrid(centre.y, pivotSeen.y + (grid.y %= pixel)), ceiling + 0.5).applyMatrix4(turn);
      this._cascadeData[i]!.set(i === 0 ? -1e10 : start, end, blendStart, pixel);

      const camera = this.cameras[i]!;
      camera.position.copy(centre);
      camera.quaternion.setFromRotationMatrix(turn);
      camera.left = camera.bottom = -radius;
      camera.right = camera.top = radius;
      camera.near = 0.5;
      camera.far = ceiling - floor + 1;
      (camera as unknown as { _reversedDepth: boolean })._reversedDepth = this.camera.reversedDepth;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const place = inner._viewports[i]!.set(i + rim, rim, 1 - 2 * rim, 1 - 2 * rim);
      inner._updateMatrix(camera, this.matrices[i]!, this.frusta[i]!, place);
    }
  }

  /** The origin of local coordinates has moved, and every place in them with it, so the pivot stays where it is on the map: or all lines would jump by a part of a pixel. */
  shift(dx: number, dz: number): void {
    this.pivot.x += dx;
    this.pivot.z += dz;
  }

  /** Takes the pivot along to the camera. The lines of the grids stay where they are, so nobody sees it. */
  private movePivot(eye: THREE.Vector3): void {
    this.pivot.copy(eye);
    const { x, y } = pivotSeen;
    pivotSeen.copy(eye).applyMatrix4(toLight);
    for (const grid of this.grids) {
      if (Number.isFinite(x)) grid.set(grid.x + x - pivotSeen.x, grid.y + y - pivotSeen.y);
      else grid.set(0, 0);
    }
  }

  /**
   * Lends the shadows to a camera that looks elsewhere, such as a mirror, until the main view is painted again. The pictures were made
   * for the slices of the main view, but each covers a whole ball, which reaches behind the main camera too. So each serves as
   * far as its ball reaches around the other camera. Beyond the last one there are no shadows.
   */
  lend(camera: THREE.PerspectiveCamera): void {
    // a slice ends at a distance straight ahead; in the corners of the picture that is further from the camera
    const up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const straight = 1 / Math.hypot(1, up, up * camera.aspect);
    let [start, before] = [-1e10, 0];
    this._cascadeData.forEach((slice, i) => {
      const { center, radius } = this.balls[i]!;
      const end = (radius - center.distanceTo(camera.position)) * straight;
      if (end <= before) {
        slice.y = slice.x; // never used
        return;
      }
      slice.set(start, end, end - BLEND * (end - before), slice.w);
      [start, before] = [slice.z, end];
    });
  }
}

// ---------------------------------------------------------------- tell three's shader about the slices
function patch(from: string | RegExp, to: string): void {
  const chunks = THREE.ShaderChunk as Record<string, string>;
  const before = chunks.shadowmap_pars_fragment!;
  const after = before.replace(from, to);
  if (after === before) throw new Error(`three.js r${THREE.REVISION} changed its shadow shader; SunShadows.ts needs a look`);
  chunks.shadowmap_pars_fragment = after;
}
// without asking for the next pixel: see shadowLook.ts
patch(/texture\( shadowMap, (vec3\( shadowCoord\.xy \+ vogelDiskSample\([^)]*\) \* radius, shadowCoord\.z \)) \)/g, shadowLook('shadowMap', '$1'));
patch(/#define SUN_LIGHT_CASCADES \d+/, `#define SUN_LIGHT_CASCADES ${SLICES}`);
// count the offset along the normal in pixels of the slice being read, so far slices get a bigger one
patch(/vec4 shadowWorldPosition = vec4\( vSunShadowWorldPosition\.xyz \+ [^;]+;/, '');
patch('sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition',
  'sunShadowMatrix[ cascadeOffset + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * cascade.w, 1.0 )');
