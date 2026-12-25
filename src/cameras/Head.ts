/**
 * What a driver's head does by itself while the vehicle moves, so that the seat does not feel like a camera on a stick:
 *
 * It gives way a little when the vehicle brakes, pulls away or takes a bend, as if on a soft spring, and comes back without swinging. The
 * eyes stay calmer than the cabin: when it pitches or leans they follow late, so on bumps the cabin moves round a steady horizon and the
 * world does not shake. And they look a little into a bend.
 *
 * All of it is worked out from the speed of the body in the physics engine, not from one picture to the next. So a slow frame, a jump of
 * the origin or a pause makes no difference.
 */
import * as THREE from 'three';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';
import { Spring } from './Spring';

/** The spring that holds the head, 1/s, see Spring.ts. A steady pull of 0.1 g moves it by 1.5 cm, and that takes about half a second. */
const NECK = 8;
/** It never goes further than this from its place, metres: to either side, up or down, and forwards. Behind it is the headrest. */
const TRAVEL = { aside: 0.07, up: 0.035, ahead: 0.07, back: 0.03 };
/** How promptly the eyes follow the cabin when that pitches and leans, 1/s, and how far they may be behind it, radians. */
const EYES = { prompt: 5.5, most: 0.04 };
/** They look as far into a bend as the vehicle turns in this time, seconds, up to a limit in radians; and how promptly, 1/s. */
const BEND = { seconds: 0.35, most: 0.15, prompt: 3 };
/** That is only so while driving forwards: not at all below the first speed, fully from the second on, m/s. */
const FORWARDS = [0.5, 3] as const;
/** The eyes keep to the cabin when its roof does not point up any more: 1 is level, 0.5 is 60 degrees over. */
const UPRIGHT = [0.4, 0.8] as const;
/** From this setting of its dial on they look into bends as far as they ever do. Above it only the head moves more. */
const LOOKS = 0.5;

export class Head {
  /** Where the head has gone from its place, in the cabin: metres to the left, up and ahead. */
  readonly shift = new THREE.Vector3();
  /** How the eyes are turned against the cabin to stay calm. */
  readonly steady = new THREE.Quaternion();
  /** How far they look into the bend, radians to the left. */
  bend = 0;
  private readonly sway = [new Spring(), new Spring(), new Spring()] as const;
  private readonly pitch = new Spring();
  private readonly lean = new Spring();
  private readonly turn = new Spring();
  private readonly before = new THREE.Vector3();

  /**
   * `eyes` is their place in the vehicle's own frame, and `dial` how much the player wants the head to move and to look into bends, 0 to 1. The horizon
   * is as steady at 0 as at 1: whoever feels unwell while driving needs that most.
   */
  update(dt: number, { object, bodies, speed }: Vehicle, eyes: THREE.Vector3, dial: number, jump: boolean): void {
    if (dt <= 0 && !jump) return; // the game stands still, for example behind a menu
    const { rigid } = bodies[0]!;
    const [v, w] = [rigid.linvel(), rigid.angvel()];
    // the speed of the head itself: high up in a cab that rocks it is another than that of the vehicle
    now.copy(eyes).applyQuaternion(object.quaternion).crossVectors(spin.set(w.x, w.y, w.z), now).add(push.set(v.x, v.y, v.z));
    if (jump) this.before.copy(now);
    push.copy(now).sub(this.before).applyQuaternion(back.copy(object.quaternion).invert());
    this.before.copy(now);
    this.sway.forEach((spring, i) => {
      const rests = jump ? 0 : -push.getComponent(i) / dt / NECK ** 2; // where this pull would hold it in the end
      const far = spring.to(rests, NECK, dt, jump);
      const most = i === 0 ? TRAVEL.aside : i === 1 ? TRAVEL.up : far > 0 ? TRAVEL.ahead : TRAVEL.back;
      this.shift.setComponent(i, dial * most * Math.tanh(far / most));
    });

    left.set(1, 0, 0).applyQuaternion(object.quaternion);
    up.set(0, 1, 0).applyQuaternion(object.quaternion);
    ahead.set(0, 0, 1).applyQuaternion(object.quaternion);
    const upright = smoothstep(UPRIGHT[0], UPRIGHT[1], up.y);
    const late = (spring: Spring, angle: number): number => {
      const behind = wrapAngle(spring.to(angle, EYES.prompt, dt, jump || upright === 0) - angle);
      return EYES.most * Math.tanh(behind / EYES.most) * upright;
    };
    const nose = late(this.pitch, Math.asin(clamp(ahead.y, -1, 1)));
    const side = late(this.lean, Math.atan2(left.y, up.y));
    this.steady.setFromEuler(angles.set(-nose, 0, side)); // about the cabin's own axes, x to the left and z ahead
    const wanted = clamp(w.y * BEND.seconds, -BEND.most, BEND.most) * smoothstep(FORWARDS[0], FORWARDS[1], speed) * upright;
    this.bend = this.turn.to(wanted, BEND.prompt, dt, jump) * Math.min(1, dial / LOOKS);
  }
}

const now = new THREE.Vector3();
const push = new THREE.Vector3();
const spin = new THREE.Vector3();
const left = new THREE.Vector3();
const up = new THREE.Vector3();
const ahead = new THREE.Vector3();
const back = new THREE.Quaternion();
const angles = new THREE.Euler();
