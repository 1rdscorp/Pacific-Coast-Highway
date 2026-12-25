/**
 * The shape of a vehicle as the camera that goes round it has to know it: a line through its middle from front to back, and how wide and
 * how high it is there. Where a trailer hangs on a tractor the line has a bend. When the trailer comes off, the line draws back to the
 * tractor within a few seconds. MAP coordinates.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import { PLATE } from '../vehicles/truckSpec';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { atLeastZero, yawOf } from './common';

/**
 * Seconds in which the line grows or shrinks when the trailer comes on or off. After the share `leaves` of that time it begins to leave the trailer.
 * After the share `stands` the trailer counts in full as something in the way: a camera behind it has risen over its roof before it moves ahead.
 */
const GLIDE = { seconds: 5, leaves: 0.4, stands: 0.5 };
/** The bend is drawn out over so many metres to either side: that of the line itself, and that of the way it points. */
const BEND = { line: 1.5, way: 3 };
/** The end of the line follows a trailer that the tractor comes out from under, and lets go of it softly: within so many metres before and after. */
const LETS_GO = 0.6;

/** One place on the line: the middle of the vehicle there, and which way it points. */
interface Slice { x: number; y: number; z: number; yaw: number }

export class Outline {
  /** From one end of the line to the other, metres. The ends are half a width inside the vehicle. */
  long = 0;
  /** Half its width and height, where it is largest. */
  aside = 0;
  up = 0;
  private readonly slice: Slice = { x: 0, y: 0, z: 0, yaw: 0 };
  private front!: VehicleBody;
  private rear: VehicleBody | null = null;
  /** 0 to 1, evenly in time: the trailer belongs to it. */
  private whole = 0;
  /** The same softly, and a little later: how much of the trailer the line takes in. */
  private takes = 0;
  private frontYaw = 0;
  private rearYaw = 0;
  /** From the front end of the line back to the kingpin, metres. */
  private toPin = Infinity;

  /** `alone` is for the line that the vehicle has without its trailer, whether that is on or not. */
  constructor(private readonly origin: FloatingOrigin, private readonly alone = false) {}

  /** How much of a trailer that has come off is in the way of a camera, 0 to 1. */
  get left(): number {
    return this.rear ? smoothstep(0, GLIDE.stands, 1 - this.whole) : 0;
  }

  /** Call at every frame. The way it points follows the vehicle within `soft` seconds, half of it, and no faster than by `most` radians per second. */
  update(dt: number, { bodies, dash }: Vehicle, soft: number, most: number, jump: boolean): void {
    const [front, rear] = [bodies[0]!, bodies[1] ?? null];
    const coupled = !!rear && !this.alone && dash.truck?.trailer !== 'off';
    const turn = (from: number, to: number) => from + (jump ? wrapAngle(to - from) : clamp(wrapAngle(to - from) * damp(soft, dt), -most * dt, most * dt));
    this.front = front;
    this.rear = rear;
    this.whole = !rear ? 0 : jump ? Number(coupled) : clamp(this.whole + (coupled ? dt : -dt) / GLIDE.seconds, 0, 1);
    this.takes = 1 - smoothstep(GLIDE.leaves, 1, 1 - this.whole);
    this.frontYaw = turn(this.frontYaw, yawOf(front, this.frontYaw));
    if (rear) this.rearYaw = turn(this.rearYaw, yawOf(rear, this.rearYaw));
    this.long = front.length - front.width - (rear ? this.under(rear) : 0);
    this.toPin = Infinity;
    if (rear) {
      this.toPin = front.middle.z + front.length / 2 - front.width / 2 - PLATE.z;
      this.long = lerp(this.long, this.toPin + rear.length - PHYSICS.trailer.kingpin - rear.width / 2, this.takes);
    }
    const [a, b] = [half(front), half(rear ?? front)];
    this.aside = lerp(a.aside, Math.max(a.aside, b.aside), this.takes);
    this.up = lerp(a.up, Math.max(a.up, b.up), this.takes);
  }

  /** The place so many metres ahead of the middle of the line. The result is only good until the next call. */
  at(ahead: number): Slice {
    const { front, rear, slice, takes } = this;
    const back = this.long / 2 - ahead; // from the front end of the line
    this.on(front, front.middle.z + front.length / 2 - front.width / 2 - back, slice);
    slice.yaw = this.frontYaw;
    if (!rear || !takes) return slice;
    const share = takes * smoothstep(this.toPin - BEND.line, this.toPin + BEND.line, back);
    const { x, y, z } = slice;
    this.on(rear, rear.middle.z + rear.length / 2 - PHYSICS.trailer.kingpin - (back - this.toPin), slice);
    slice.x = lerp(x, slice.x, share);
    slice.y = lerp(y, slice.y, share);
    slice.z = lerp(z, slice.z, share);
    slice.yaw += wrapAngle(this.rearYaw - this.frontYaw) * takes * smoothstep(this.toPin - BEND.way, this.toPin + BEND.way, back);
    return slice;
  }

  /** How much of the rear end of the tractor is under a trailer, metres. Nobody can look at that, so the line of the tractor alone ends before it. */
  private under({ object, middle, width, length }: VehicleBody): number {
    const { front } = this;
    at.set(0, 0, middle.z + length / 2).applyQuaternion(object.quaternion).add(object.position);
    at.sub(front.object.position).applyQuaternion(back.copy(front.object.quaternion).invert());
    return Math.min(atLeastZero(at.z - (front.middle.z - front.length / 2), LETS_GO), front.length / 2) * smoothstep(width, width / 2, Math.abs(at.x));
  }

  /** The middle of a body so many metres ahead of its own origin, half way between road and roof. */
  private on(b: VehicleBody, ahead: number, out: Slice): void {
    at.set(0, (b.middle.y + b.height / 2 - b.restHeight) / 2, ahead).applyQuaternion(b.object.quaternion).add(b.object.position);
    out.x = this.origin.toMapX(at.x);
    out.y = at.y;
    out.z = this.origin.toMapZ(at.z);
  }
}

/** Half the width and half the height of a body as it lies there now: on its side, one is the other. */
function half(b: VehicleBody): { aside: number; up: number } {
  const [wide, high] = [b.width / 2, (b.middle.y + b.height / 2 + b.restHeight) / 2];
  const upright = Math.min(1, Math.abs(up.set(0, 1, 0).applyQuaternion(b.object.quaternion).y));
  const lying = Math.sqrt(1 - upright ** 2);
  return { aside: wide * upright + high * lying, up: high * upright + wide * lying };
}

const at = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Quaternion();
