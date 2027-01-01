/**
 * Follows behind the car on an invisible boom. The boom swings round smoothly, tilts with the road and
 * gets shorter when a hillside is in the way. In a bend the view turns a little towards the way out.
 * It works in MAP coordinates, so origin jumps pass unnoticed.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';
import { Glance } from './Glance';
import { MouseLook } from './MouseLook';
import type { Wish } from './Wish';

/** Half-lives in seconds: smaller follows more tightly. */
const EASE = { swing: 0.11, height: 0.06, tilt: 0.3, stretch: 0.4, bend: 0.25, shorten: 0.04, lengthen: 0.5 };
/** The same for a 4x4 that crawls over rocks: it pitches and sways at every one of them, and a boom that did so too would shake the whole world. It is all so below the first speed and nothing of it from the second one on, m/s. */
const ROCKS = { swing: 0.2, height: 0.16, tilt: 0.9, bend: 0.6, speeds: [4, 11] } as const;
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
/** The furthest that the view goes up and down, radians, and the most that stick and keys turn it: to the side, up and down. */
const LIMIT = { up: -0.3, down: 1.1 };
const GLANCE = { aside: 1.75, up: 0.25, down: 0.7 };

export class ChaseCamera {
  private readonly look = new MouseLook(Math.PI, LIMIT.up, LIMIT.down);
  private readonly glance = new Glance();
  /** Looking back, from ahead of the car. */
  private back = false;
  private yaw = 0;
  private carYaw = 0;
  private tilt = 0;
  private height = 0;
  private stretch = 0;
  private bend = 0;
  private reach = 1;

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, jump: boolean): void {
    const { object, views, speed, dash } = vehicle;
    const ease = (halfLife: number) => (jump ? 1 : damp(halfLife, dt));
    const crawls = dash.offroad ? 1 - smoothstep(ROCKS.speeds[0], ROCKS.speeds[1], Math.abs(speed)) : 0;
    const flip = jump || wish.back !== this.back; // looking back and ahead again is a cut
    this.back = wish.back;
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    const upright = up.set(0, 1, 0).applyQuaternion(object.quaternion).y > UPRIGHT; // a tumbling car has no useful heading, so keep the last one
    const carYaw = upright ? Math.atan2(forward.x, forward.z) : this.carYaw;
    const turning = jump || dt <= 0 ? 0 : wrapAngle(carYaw - this.carYaw) / dt;
    this.carYaw = carYaw;
    if (jump) this.look.reset();
    this.look.update(dt, wish, speed);
    this.glance.update(dt, wish, jump);
    const aside = this.look.yaw + this.glance.yaw(GLANCE.aside);
    this.yaw = jump ? carYaw : this.yaw + clamp(wrapAngle(carYaw - this.yaw) * ease(lerp(EASE.swing, ROCKS.swing, crawls)), -FASTEST * dt, FASTEST * dt);
    this.tilt += ((upright ? Math.asin(forward.y) : 0) - this.tilt) * ease(lerp(EASE.tilt, ROCKS.tilt, crawls));
    this.stretch += (clamp(Math.abs(speed) / 30, 0, 1) * STRETCH - this.stretch) * ease(EASE.stretch);
    this.bend += (clamp(turning * BEND_LOOK.seconds, -BEND_LOOK.most, BEND_LOOK.most) - this.bend) * ease(lerp(EASE.bend, ROCKS.bend, crawls));

    // the point the boom is fixed to; only its height is smoothed, to take out the suspension's shake
    const t = views.chaseTarget;
    const x = this.origin.toMapX(object.position.x) + Math.sin(carYaw) * t.z;
    const z = this.origin.toMapZ(object.position.z) + Math.cos(carYaw) * t.z;
    this.height = jump ? object.position.y + t.y : this.height + (object.position.y + t.y - this.height) * ease(lerp(EASE.height, ROCKS.height, crawls));

    const round = aside + (this.back ? Math.PI : 0);
    const yaw = this.yaw + round;
    const pitch = clamp(this.look.pitch + this.glance.pitch(GLANCE.down, GLANCE.up), LIMIT.up, LIMIT.down);
    const rise = Math.atan2(views.chaseHeight, views.chaseDistance) - this.tilt * Math.cos(round) + pitch;
    const length = Math.hypot(views.chaseHeight, views.chaseDistance) + this.stretch;
    const back = -Math.cos(rise) * length;
    boom.set(Math.sin(yaw) * back, Math.sin(rise) * length, Math.cos(yaw) * back);
    const free = this.freeReach(x, z);
    this.reach += (free - this.reach) * (flip ? 1 : ease(free < this.reach ? EASE.shorten : EASE.lengthen));

    const cx = x + boom.x * this.reach;
    const cz = z + boom.z * this.reach;
    let cy = this.height + boom.y * this.reach;
    cy = Math.max(cy, this.ground.height(cx, cz, cy) + CLEARANCE);
    camera.position.set(this.origin.toLocalX(cx), cy, this.origin.toLocalZ(cz));
    const down = Math.atan2(cy - this.height - AIM_ABOVE, Math.hypot(boom.x, boom.z) * this.reach);
    const into = this.back ? 0 : this.bend * (1 - Math.min(1, Math.abs(aside) * 2));
    camera.quaternion.setFromEuler(angles.set(-down, Math.PI + yaw + into, 0, 'YXZ'));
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
