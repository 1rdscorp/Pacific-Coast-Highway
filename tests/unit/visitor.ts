/** Stands in for a player who looks at a vehicle from all sides: moves the camera that goes round it, and tells what it sees. For the tests of that camera. */
import * as THREE from 'three';
import { CameraRig } from '../../src/cameras/CameraRig';
import { wrapAngle } from '../../src/core/math';
import { Controls } from '../../src/input/Controls';
import type { DriveInput, Input, Look } from '../../src/input/Input';
import type { VehicleBody } from '../../src/vehicles/Vehicle';
import { idle, type Rig } from './physicsRig';

const V = THREE.Vector3;
export const DEGREES = 180 / Math.PI;
export const FRAME = 1 / 60;
/** The camera is turned past what it looks at, so that this is to the right of the middle of the picture: by that share of the way to its edge. */
const ASIDE = 0.11;
const UP = new V(0, 1, 0);

/** Somebody who looks at a vehicle from all sides. */
export class Visitor {
  readonly look: Look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
  readonly camera: THREE.PerspectiveCamera;
  readonly cameras: CameraRig;

  constructor(readonly rig: Rig, aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1e5);
    const input = { look: this.look, controls: new Controls(null), driving: true, flying: false, isHeld: () => false } as unknown as Input;
    this.cameras = new CameraRig(this.camera, input, rig.origin, rig.ctx.ground);
    this.cameras.mode = 'orbit';
    this.cameras.update(FRAME, rig.car);
  }

  /** So many frames, while the vehicle stands. */
  wait(frames: number, each: () => void = () => {}): this {
    for (let k = 0; k < frames; k++) {
      this.cameras.update(FRAME, this.rig.car);
      Object.assign(this.look, { dx: 0, dy: 0, wheel: 0 });
      each();
    }
    return this;
  }

  /** While somebody drives. */
  ride(seconds: number, each: (t: number) => void = () => {}, input: ((t: number) => Partial<DriveInput>) | null = null, dt = FRAME): this {
    const drive = idle();
    for (let k = 0; k < seconds / dt; k++) {
      if (input) this.rig.frame(dt, Object.assign(drive, idle(), input(k * dt)));
      else this.rig.autodrive(dt, drive);
      this.cameras.update(dt, this.rig.car);
      Object.assign(this.look, { dx: 0, dy: 0, wheel: 0 });
      each(k * dt);
    }
    return this;
  }

  /** Goes to a side and a height by dragging, and to a distance with the mouse wheel: looks for the way as a player would. */
  goTo({ left, down, near }: { left?: number; down?: number; near?: number }): this {
    for (let k = 0; k < 400; k++) {
      const [round, over] = [left === undefined ? 0 : wrapAngle(left / DEGREES - this.round), down === undefined ? 0 : down / DEGREES - this.over];
      if (Math.abs(round) + Math.abs(over) < 0.01) break;
      this.look.dx = -THREE.MathUtils.clamp((0.3 * round) / 0.0045, -40, 40);
      this.look.dy = THREE.MathUtils.clamp((0.3 * over) / 0.0045, -40, 40);
      this.wait(1);
    }
    for (let k = 0; near !== undefined && k < 80 && Math.abs(this.away - near) > near * 0.1; k++) {
      this.look.wheel = Math.sign(near - this.away);
      this.wait(4);
    }
    return this.wait(40);
  }

  /** Straight to a side, a height, and a distance, as if a player had left it there: degrees to the left of straight ahead, degrees down, metres. */
  leaveAt(left: number, down: number, near: number): this {
    const { stands } = (this.cameras as unknown as { orbit: { stands: Map<string, object> } }).orbit;
    Object.assign(stands.get(this.rig.car.name)!, { round: left / DEGREES, above: down / DEGREES, far: near });
    this.cameras.snap();
    return this.wait(1);
  }

  /** From the camera to what it looks at. */
  get way(): THREE.Vector3 {
    const { camera } = this;
    const aside = Math.atan(ASIDE * camera.aspect * Math.tan(camera.fov / 2 / DEGREES));
    return camera.getWorldDirection(new V()).applyAxisAngle(UP, -aside);
  }
  /** Which way that is: as an angle round the vehicle from straight ahead of it to the left, and down, radians. */
  get round(): number {
    const { way } = this;
    const nose = new V(0, 0, 1).applyQuaternion(this.rig.car.object.quaternion);
    return wrapAngle(Math.atan2(-way.x, -way.z) - Math.atan2(nose.x, nose.z));
  }
  get over(): number {
    return -Math.asin(THREE.MathUtils.clamp(this.way.y, -1, 1));
  }
  /** Metres to the bodywork, and to the ground below or the sea. */
  get away(): number {
    return Math.min(...this.rig.car.bodies.map((b) => fromBody(b, this.camera.position)));
  }
  get overGround(): number {
    const { x, y, z } = this.camera.position;
    return y - Math.max(0, this.rig.ctx.ground.height(this.rig.origin.toMapX(x), this.rig.origin.toMapZ(z), y));
  }

  /** Where a place in the frame of a body is in the picture, -1 to 1. */
  sees(body: VehicleBody, x: number, y: number, z: number): THREE.Vector3 {
    this.camera.updateMatrixWorld(true);
    return body.object.localToWorld(new V(x, y, z)).project(this.camera);
  }

  /** How far the corners of the vehicle are from the middle of the picture, as a share of the way to its edge. */
  get furthestCorner(): number {
    return Math.max(...this.rig.car.bodies.flatMap((b) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const p = this.sees(b, b.middle.x + (k & 1 ? 0.5 : -0.5) * b.width, b.middle.y + (k & 2 ? 0.5 : -0.5) * b.height, b.middle.z + (k & 4 ? 0.5 : -0.5) * b.length);
      return p.z < 1 ? Math.max(Math.abs(p.x), Math.abs(p.y)) : Infinity;
    })));
  }

  /** Whether a hill is between the camera and the vehicle: that hides the point it looks at. */
  get hidden(): boolean {
    const { way, away: reach, camera: { position: from } } = this;
    return [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].some((share) => {
      const p = from.clone().addScaledVector(way, share * reach);
      return this.rig.ctx.ground.height(this.rig.origin.toMapX(p.x), this.rig.origin.toMapZ(p.z), p.y) > p.y;
    });
  }
}

/** How far a place is from the box round a body, metres. 0 inside it. */
export function fromBody({ object, middle, width, height, length, restHeight }: VehicleBody, place: THREE.Vector3): number {
  const p = object.worldToLocal(place.clone());
  const top = middle.y + height / 2;
  return Math.hypot(Math.max(0, Math.abs(p.x) - width / 2), Math.max(0, p.y - top, -restHeight - p.y), Math.max(0, Math.abs(p.z - middle.z) - length / 2));
}
