/** A free camera for looking at the scenery: the driving keys move it, the mouse, the stick or the keys turn it, the mouse wheel sets its speed. */
import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Input } from '../input/Input';
import type { Ground } from '../map/Ground';
import { Glide } from './Glide';
import type { Wish } from './Wish';

/** Metres per second. The wheel changes the speed by `step` per notch; Shift multiplies it. */
const SPEED = { start: 25, slowest: 2, fastest: 250, step: 1.25, shift: 5 };
/** Half-life of starting and stopping, seconds. */
const GLIDE = 0.08;
/** Space kept above the ground and the sea, metres. */
const FLOOR = 1.3;
const STEEPEST = 1.5;
/** How fast stick and keys turn it, radians per second: to the side, and up and down. */
const TURN = { aside: 1.6, up: 1 };

export class FlyCamera {
  /** Map coordinates. */
  private readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private speed = SPEED.start;
  private readonly aside = new Glide();
  private readonly up = new Glide();

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  /** Takes over from wherever the camera is now, looking the same way. */
  startFrom(camera: THREE.PerspectiveCamera): void {
    this.position.set(this.origin.toMapX(camera.position.x), camera.position.y, this.origin.toMapZ(camera.position.z));
    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.yaw = Math.atan2(ahead.x, ahead.z);
    this.pitch = Math.asin(clamp(ahead.y, -1, 1));
    this.velocity.set(0, 0, 0);
  }

  update(camera: THREE.PerspectiveCamera, dt: number, input: Input, wish: Wish): void {
    this.yaw += wish.left - this.aside.move(wish.x * TURN.aside * wish.quick, dt);
    this.pitch = clamp(this.pitch - wish.down + this.up.move(wish.y * TURN.up * wish.quick, dt), -STEEPEST, STEEPEST);
    this.speed = clamp(this.speed * SPEED.step ** -wish.wheel, SPEED.slowest, SPEED.fastest);

    ahead.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const key = (plus: Parameters<Input['isHeld']>[0], minus: Parameters<Input['isHeld']>[0]) =>
      input.driving ? Number(input.isHeld(plus)) - Number(input.isHeld(minus)) : 0;
    wanted.set(0, key('flyUp', 'flyDown'), 0).addScaledVector(ahead, key('throttle', 'brake')).addScaledVector(right, key('right', 'left'));
    wanted.normalize().multiplyScalar(this.speed * (input.isHeld('flyFast') ? SPEED.shift : 1));
    this.velocity.lerp(wanted, damp(GLIDE, dt));
    this.position.addScaledVector(this.velocity, dt);

    const p = this.position;
    p.y = Math.max(p.y, Math.max(0, this.ground.height(p.x, p.z, p.y)) + FLOOR);
    camera.position.set(this.origin.toLocalX(p.x), p.y, this.origin.toLocalZ(p.z));
    camera.quaternion.setFromEuler(angles.set(this.pitch, this.yaw + Math.PI, 0, 'YXZ'));
  }
}

const ahead = new THREE.Vector3();
const right = new THREE.Vector3();
const wanted = new THREE.Vector3();
const angles = new THREE.Euler();
