/**
 * Follows behind the car on an invisible boom. The boom swings round smoothly, tilts with the road and
 * gets shorter when a hillside is in the way. In a bend the view turns a little towards the way out.
 * It works in MAP coordinates, so origin jumps pass unnoticed.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';
import { MouseLook } from './MouseLook';

/** Half-lives in seconds: smaller follows more tightly. */
const EASE = { swing: 0.11, height: 0.06, tilt: 0.3, stretch: 0.4, bend: 0.25, shorten: 0.04, lengthen: 0.5 };
/** The boom is this much longer at 30 m/s than standing still, metres. */
const STRETCH = 1.3;
/** Looks this many seconds of turning ahead in bends, up to a limit in radians. */
const BEND_LOOK = { seconds: 0.45, most: 0.22 };
/** The view aims this far above the point the boom is fixed to, which puts the car below the middle. */
const AIM_ABOVE = 0.55;
/** Space kept between the camera and the ground, metres. */
const CLEARANCE = 0.45;
/** The boom never gets shorter than this share of its length. */
const SHORTEST = 0.45;
/** Places along the boom that are checked for hillsides. */
const CHECKS = [0.45, 0.6, 0.75, 0.88, 1];
/** It only follows the heading of a car whose roof points up at least this much: 1 is level, 0.5 is 60 degrees over. */
const UPRIGHT = 0.5;
/** It never swings round faster than this, radians per second. */
const FASTEST = 3.5;

export class ChaseCamera {
  private readonly look = new MouseLook(Math.PI, -0.3, 1.1);
  private yaw = 0;
  private carYaw = 0;
  private tilt = 0;
  private height = 0;
  private stretch = 0;
  private bend = 0;
  private reach = 1;

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, drag: { dx: number; dy: number; held: boolean }, jump: boolean): void {
    const { object, views, speed } = vehicle;
    const ease = (halfLife: number) => (jump ? 1 : damp(halfLife, dt));
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    const upright = up.set(0, 1, 0).applyQuaternion(object.quaternion).y > UPRIGHT; // a tumbling car has no useful heading, so keep the last one
    const carYaw = upright ? Math.atan2(forward.x, forward.z) : this.carYaw;
    const turning = jump || dt <= 0 ? 0 : wrapAngle(carYaw - this.carYaw) / dt;
    this.carYaw = carYaw;
    if (jump) this.look.reset();
    this.look.update(dt, drag, speed);
    this.yaw = jump ? carYaw : this.yaw + clamp(wrapAngle(carYaw - this.yaw) * ease(EASE.swing), -FASTEST * dt, FASTEST * dt);
    this.tilt += ((upright ? Math.asin(forward.y) : 0) - this.tilt) * ease(EASE.tilt);
    this.stretch += (clamp(Math.abs(speed) / 30, 0, 1) * STRETCH - this.stretch) * ease(EASE.stretch);
    this.bend += (clamp(turning * BEND_LOOK.seconds, -BEND_LOOK.most, BEND_LOOK.most) - this.bend) * ease(EASE.bend);

    // the point the boom is fixed to; only its height is smoothed, to take out the suspension's shake
    const t = views.chaseTarget;
    const x = this.origin.toMapX(object.position.x) + Math.sin(carYaw) * t.z;
    const z = this.origin.toMapZ(object.position.z) + Math.cos(carYaw) * t.z;
    this.height = jump ? object.position.y + t.y : this.height + (object.position.y + t.y - this.height) * ease(EASE.height);

    const yaw = this.yaw + this.look.yaw;
    const rise = Math.atan2(views.chaseHeight, views.chaseDistance) - this.tilt + this.look.pitch;
    const length = Math.hypot(views.chaseHeight, views.chaseDistance) + this.stretch;
    const back = -Math.cos(rise) * length;
    boom.set(Math.sin(yaw) * back, Math.sin(rise) * length, Math.cos(yaw) * back);
    const free = this.freeReach(x, z);
    this.reach += (free - this.reach) * ease(free < this.reach ? EASE.shorten : EASE.lengthen);

    const cx = x + boom.x * this.reach;
    const cz = z + boom.z * this.reach;
    let cy = this.height + boom.y * this.reach;
    cy = Math.max(cy, this.ground.height(cx, cz, cy) + CLEARANCE);
    camera.position.set(this.origin.toLocalX(cx), cy, this.origin.toLocalZ(cz));
    const down = Math.atan2(cy - this.height - AIM_ABOVE, Math.hypot(boom.x, boom.z) * this.reach);
    const aside = this.bend * (1 - Math.min(1, Math.abs(this.look.yaw) * 2));
    camera.quaternion.setFromEuler(angles.set(-down, Math.PI + yaw + aside, 0, 'YXZ'));
  }

  /** How much of the boom (0..1) fits between the car and the first hillside behind it. */
  private freeReach(x: number, z: number): number {
    let before = 0;
    let gapBefore = 1;
    for (const at of CHECKS) {
      const y = this.height + boom.y * at;
      const gap = y - this.ground.height(x + boom.x * at, z + boom.z * at, y) - CLEARANCE;
      if (gap < 0) return Math.max(SHORTEST, lerp(before, at, gapBefore / (gapBefore - gap)));
      before = at;
      gapBefore = gap;
    }
    return 1;
  }
}

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const boom = new THREE.Vector3();
const angles = new THREE.Euler();
