/** Something springy that a vehicle has pushed over: it stays down for as long as it has to, then swings back up. */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import type { Breakable } from './Breakable';

/** As flat as it can lie, radians from upright. */
const FLAT = 1.5;
/** Swinging less than this it stands still again: radians, and radians per second. */
const STILL = 0.004;
const STILL_RATE = 0.05;

export class Leaning {
  /** Radians from upright, now and at the tick before, and how fast that grows. Below 0 it leans the other way. */
  angle = 0;
  rate = 0;
  private before = 0;
  /** The way it leans on the map, one metre long. */
  dirX = 0;
  dirZ = 1;
  /** A vehicle is holding it down. */
  held = false;
  private readonly foot: THREE.Vector3;
  private readonly pull: number;
  private readonly drag: number;

  constructor(private readonly thing: Breakable) {
    const { swings, damping } = PHYSICS.scenery.breakaway.spring[thing.kind];
    this.pull = (2 * Math.PI * swings) ** 2;
    this.drag = 2 * damping * 2 * Math.PI * swings;
    this.foot = new THREE.Vector3(thing.x, thing.y, thing.z);
  }

  /** From now on it leans towards (x, z). What there is of the old lean in that direction stays. */
  aim(x: number, z: number): void {
    const size = Math.hypot(x, z);
    if (size < 1e-3) return;
    const same = (x * this.dirX + z * this.dirZ) / size;
    this.angle *= same;
    this.before *= same;
    this.rate *= same;
    this.dirX = x / size;
    this.dirZ = z / size;
  }

  /** One physics tick, in which a vehicle bends it to at least `least` radians. False once it stands still again. */
  tick(least: number, dt: number): boolean {
    this.before = this.angle;
    this.held = least > 0;
    this.rate -= (this.pull * this.angle + this.drag * this.rate) * dt;
    const free = this.angle + this.rate * dt;
    this.angle = clamp(this.held ? Math.max(free, least) : free, -FLAT, FLAT);
    if (this.angle !== free) this.rate = (this.angle - this.before) / dt;
    return this.held || Math.abs(this.angle) > STILL || Math.abs(this.rate) > STILL_RATE;
  }

  /** The turn that takes it from upright to where it is now. */
  tilt(out: THREE.Quaternion, angle = this.angle): THREE.Quaternion {
    return out.setFromAxisAngle(this.axis(axis), angle);
  }

  /** It turns about this line through its foot. */
  axis(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.dirZ, 0, -this.dirX);
  }

  /** Shows it `alpha` of the way between the last two ticks. */
  present(alpha: number): void {
    const { x, y, z } = this.foot;
    motion.makeRotationFromQuaternion(this.tilt(turn, lerp(this.before, this.angle, alpha)));
    motion.multiply(shift.makeTranslation(-x, -y, -z)).premultiply(shift.makeTranslation(x, y, z));
    this.thing.move(motion);
  }
}

const axis = new THREE.Vector3();
const turn = new THREE.Quaternion();
const motion = new THREE.Matrix4();
const shift = new THREE.Matrix4();
