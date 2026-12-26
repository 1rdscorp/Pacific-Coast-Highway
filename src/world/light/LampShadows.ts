/**
 * Shadows in the light of the player's own headlights. From the driver's seat they hide behind what throws them, but from behind the car one sees every post
 * and bush cut a dark strip out of the light, and a hill keeps it from what lies behind.
 *
 * The pictures of the sun's shadows lie side by side in one texture. This adds a fourth one beside them, seen from between the headlights. So the shaders
 * need no texture more, and no new program when it comes and goes: it is only painted while it is wanted. On a night without a moon it is the only one, and
 * nothing is drawn into the others, but for the few times when the atmosphere asks for them.
 */
import * as THREE from 'three';
import { SLICES, SunShadows } from '../atmosphere/SunShadows';
import { lampShadowMatrix } from './lampPatch';

/**
 * What the picture covers, degrees across, and its width compared with its height; it looks down a little, radians, because above the horizon there is not
 * much light.
 */
const VIEW = { across: 72, shape: 2.2, down: 0.09 };
/** From here to there, metres. What is nearer than that is the bumper. */
const [NEAR, FAR] = [0.65, 130];

export class LampShadows extends SunShadows {
  /** Between the headlights. Set `wanted` for the frames in which the picture shall be there. */
  readonly eye = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan((VIEW.across * Math.PI) / 360) / VIEW.shape) * 180) / Math.PI, VIEW.shape, NEAR, FAR);
  wanted = false;
  private readonly matrix4 = new THREE.Matrix4();
  private readonly place = new THREE.Vector4();
  /** Sun or moon throw shadows. */
  private sun = true;

  constructor(mapSize: number, distance: number) {
    super(mapSize, distance);
    const inner = this as unknown as { _frameExtents: THREE.Vector2; _viewports: THREE.Vector4[] };
    inner._frameExtents.set(SLICES + 1, 1);
    inner._viewports.push(this.place);
    // the atmosphere says by this whether sun or moon are worth a shadow, and three.js reads from it whether there is anything to paint
    Object.defineProperty(this, 'autoUpdate', { get: () => this.sun || this.wanted, set: (on: boolean) => { this.sun = on; } });
  }

  /** Puts the camera between the headlights, which shine this way. */
  lookFrom(middle: THREE.Vector3, ahead: THREE.Vector3, up: THREE.Vector3): void {
    const { eye } = this;
    eye.position.copy(middle);
    aim.copy(ahead).multiplyScalar(Math.cos(VIEW.down)).addScaledVector(up, -Math.sin(VIEW.down)).add(middle);
    eye.up.copy(up);
    eye.lookAt(aim);
    eye.updateMatrixWorld();
  }

  getViewportCount(): number { return SLICES + (this.wanted ? 1 : 0); }
  // three.js asks for every picture in turn; those of the sun are plain projections
  override getCamera(i = 0): THREE.OrthographicCamera { return i === SLICES ? (this.eye as unknown as THREE.OrthographicCamera) : super.getCamera(i); }
  override getMatrix(i = 0): THREE.Matrix4 { return i === SLICES ? this.matrix4 : super.getMatrix(i); }
  override getFrustum(i = 0): THREE.Frustum { return i === SLICES ? view : this.sun || this.needsUpdate ? super.getFrustum(i) : NOTHING; }

  override updateMatrices(light: THREE.Light, viewCamera?: THREE.Camera): void {
    super.updateMatrices(light, viewCamera);
    if (!this.wanted) return;
    const { eye, matrix4, place } = this;
    (eye as unknown as { _reversedDepth: boolean })._reversedDepth = this.camera.reversedDepth;
    eye.updateProjectionMatrix();
    const rim = 2 / this.mapSize.x;
    place.set(SLICES + rim, rim, 1 - 2 * rim, 1 - 2 * rim);
    (this as unknown as { _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void })._updateMatrix(eye, matrix4, view, place);
    lampShadowMatrix.set(matrix4.elements);
  }
}

/** A view in which there is nothing. */
const NOTHING = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(), -1e9)));
/** What that picture covers in this frame. */
const view = new THREE.Frustum();
const aim = new THREE.Vector3();

/** The bodywork that carries the headlights does not stand in their light. Once is enough for a vehicle. */
export function noLampShadow(object: THREE.Object3D): void {
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !part.castShadow) return;
    const seen = part.intersectsFrustum.bind(part);
    part.intersectsFrustum = (frustum) => frustum !== view && seen(frustum);
  });
}
