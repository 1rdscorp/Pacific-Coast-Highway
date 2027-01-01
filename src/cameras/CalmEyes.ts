/**
 * The eyes stay calmer than the cabin: when it pitches or leans they follow late. So on bumps and rocks the cabin moves round a steady horizon, and the world does not shake. A 4x4 rocks ten times as much on a
 * trail as a car does on the highway, so there they are given more time and may be further behind.
 */
import * as THREE from 'three';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';
import { Spring } from './Spring';

/** How promptly they follow, 1/s, and how far they may be behind, radians. */
const FOLLOWS = { road: { prompt: 5.5, most: 0.04 }, trail: { prompt: 3.5, most: 0.1 } };
/** They keep to the cabin when its roof does not point up any more: 1 is level, 0.5 is 60 degrees over. */
const UPRIGHT = [0.4, 0.8] as const;

export class CalmEyes {
  /** How they are turned against the cabin. */
  readonly turn = new THREE.Quaternion();
  /** Whether its roof points up, 0 to 1. */
  upright = 1;
  private readonly pitch = new Spring();
  private readonly lean = new Spring();

  /** Once per frame, while the game goes on. With `jump` they are where the cabin is. */
  update(dt: number, { object, dash }: Pick<Vehicle, 'object' | 'dash'>, jump: boolean): void {
    const { prompt, most } = dash.offroad ? FOLLOWS.trail : FOLLOWS.road;
    left.set(1, 0, 0).applyQuaternion(object.quaternion);
    up.set(0, 1, 0).applyQuaternion(object.quaternion);
    ahead.set(0, 0, 1).applyQuaternion(object.quaternion);
    this.upright = smoothstep(UPRIGHT[0], UPRIGHT[1], up.y);
    const late = (spring: Spring, angle: number): number => {
      const behind = wrapAngle(spring.to(angle, prompt, dt, jump || this.upright === 0) - angle);
      return most * Math.tanh(behind / most) * this.upright;
    };
    const nose = late(this.pitch, Math.asin(clamp(ahead.y, -1, 1)));
    const side = late(this.lean, Math.atan2(left.y, up.y));
    this.turn.setFromEuler(angles.set(-nose, 0, side)); // about the cabin's own axes, x to the left and z ahead
  }
}

const left = new THREE.Vector3();
const up = new THREE.Vector3();
const ahead = new THREE.Vector3();
const angles = new THREE.Euler();
