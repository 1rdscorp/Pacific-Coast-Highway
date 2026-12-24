/**
 * Shadows cast by the sun, crisp round the car and still there a few hundred metres away.
 *
 * One shadow picture cannot do both, so the view is cut into slices by distance and each slice gets a
 * picture of its own ("cascades"): the nearest covers little ground in fine detail, the last a lot of ground
 * coarsely. Each picture only ever moves by whole pixels of itself, otherwise shadow edges would crawl
 * as the car drives.
 *
 * three.js has the shader for this (its SunLight), fixed at two slices. The slice fitting below is adapted
 * from its SunLightShadow class (MIT licence), for any number of slices and with a longer reach towards the
 * sun so that hills and bridge arches outside the view still cast shadows into it.
 */
import * as THREE from 'three';

export const SLICES = 3;
/** Where each slice ends, as a share of the shadow distance in the graphics settings. */
const SLICE_ENDS = [0.07, 0.28, 1];
/** Share of a slice over which it melts into the next one. */
const BLEND = 0.12;
/** Things this far towards the sun can still cast a shadow into view, metres. */
const CASTER_REACH = 1200;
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
const nearCorners = many(4, () => new THREE.Vector3());
const farCorners = many(4, () => new THREE.Vector3());
const corners = many(8, () => new THREE.Vector3());

export class SunShadows extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isSunLightShadow = true;
  /** Per slice, read by the shader: start, end, where the blend starts (metres ahead), size of a pixel on the ground. */
  readonly _cascadeData = many(SLICES, () => new THREE.Vector4());
  private readonly cameras = many(SLICES, () => new THREE.OrthographicCamera());
  private readonly matrices = many(SLICES, () => new THREE.Matrix4());
  private readonly frusta = many(SLICES, () => new THREE.Frustum());

  constructor(mapSize: number, readonly distance: number) {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, distance));
    this.mapSize.set(mapSize, mapSize);
    this.normalBias = NORMAL_OFFSET;
    this.bias = -DEPTH_OFFSET / (CASTER_REACH + distance);
    const inner = this as unknown as Internals;
    inner._viewportCount = SLICES;
    inner._frameExtents.set(SLICES, 1); // the pictures sit side by side in one texture
    inner._viewports = many(SLICES, () => new THREE.Vector4());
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
    toLight.copy(turn).transpose().multiply(view.matrixWorld);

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
      let floor = Infinity;
      for (const p of corners) {
        radius = Math.max(radius, p.distanceTo(centre));
        floor = Math.min(floor, p.z);
      }
      // a ball round the slice keeps its size however the camera turns; rounding hides tiny errors
      radius = Math.ceil(radius * 16) / 16 / (1 - 1 / pixels);
      const pixel = (2 * radius) / pixels;
      centre.set(Math.round(centre.x / pixel) * pixel, Math.round(centre.y / pixel) * pixel, ceiling + 0.5).applyMatrix4(turn);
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
}

// ---------------------------------------------------------------- tell three's shader about the slices
function patch(from: string | RegExp, to: string): void {
  const chunks = THREE.ShaderChunk as Record<string, string>;
  const before = chunks.shadowmap_pars_fragment!;
  const after = before.replace(from, to);
  if (after === before) throw new Error(`three.js r${THREE.REVISION} changed its shadow shader; SunShadows.ts needs a look`);
  chunks.shadowmap_pars_fragment = after;
}
patch(/#define SUN_LIGHT_CASCADES \d+/, `#define SUN_LIGHT_CASCADES ${SLICES}`);
// count the offset along the normal in pixels of the slice being read, so far slices get a bigger one
patch(/vec4 shadowWorldPosition = vec4\( vSunShadowWorldPosition\.xyz \+ [^;]+;/, '');
patch('sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition',
  'sunShadowMatrix[ cascadeOffset + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * cascade.w, 1.0 )');
