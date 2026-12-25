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
import { yawOf } from './common';

/** Seconds in which the line grows and shrinks when the trailer comes on or off. */
const GLIDE = 2.5;
/** The bend is drawn out over so many metres to either side: that of the line itself, and that of the way it points. */
const BEND = { line: 1.5, way: 3 };

/** One place on the line: the middle of the vehicle there, which way it points, and half its width and height. */
export interface Slice { x: number; y: number; z: number; yaw: number; aside: number; up: number }

export class Outline {
  /** From one end of the line to the other, metres. The ends are half a width inside the vehicle. */
  long = 0;
  /** Half its width and height, where it is largest. */
  aside = 0;
  up = 0;
  private readonly slice: Slice = { x: 0, y: 0, z: 0, yaw: 0, aside: 0, up: 0 };
  private front!: VehicleBody;
  private rear: VehicleBody | null = null;
  /** 0 to 1: the trailer belongs to it. */
  private whole = 0;
  private frontYaw = 0;
  private rearYaw = 0;
  /** From the front end of the line back to the kingpin, metres. */
  private toPin = Infinity;

  constructor(private readonly origin: FloatingOrigin) {}

  /** Call at every frame. The way it points follows the vehicle within `soft` seconds, half of it. */
  update(dt: number, { bodies, dash }: Vehicle, soft: number, jump: boolean): void {
    const [front, rear] = [bodies[0]!, bodies[1] ?? null];
    const coupled = !!rear && dash.truck?.trailer !== 'off';
    const ease = jump ? 1 : damp(soft, dt);
    this.front = front;
    this.rear = rear;
    this.whole = !rear ? 0 : jump ? Number(coupled) : clamp(this.whole + (coupled ? dt : -dt) / GLIDE, 0, 1);
    this.frontYaw += wrapAngle(yawOf(front, this.frontYaw) - this.frontYaw) * ease;
    if (rear) this.rearYaw += wrapAngle(yawOf(rear, this.rearYaw) - this.rearYaw) * ease;
    const alone = front.length - front.width;
    this.long = alone;
    this.toPin = Infinity;
    if (rear) {
      this.toPin = front.middle.z + front.length / 2 - front.width / 2 - PLATE.z;
      this.long = lerp(alone, this.toPin + rear.length - PHYSICS.trailer.kingpin - rear.width / 2, smoothstep(0, 1, this.whole));
    }
    const [a, b] = [half(front), rear && this.whole > 0 ? half(rear) : half(front)];
    this.aside = Math.max(a.aside, b.aside);
    this.up = Math.max(a.up, b.up);
  }

  /** The place so many metres ahead of the middle of the line. The result is only good until the next call. */
  at(ahead: number): Slice {
    const { front, rear, slice, whole } = this;
    const back = this.long / 2 - ahead; // from the front end of the line
    const size = half(front);
    this.on(front, front.middle.z + front.length / 2 - front.width / 2 - back, slice);
    Object.assign(slice, { yaw: this.frontYaw, ...size });
    if (!rear || !whole) return slice;
    const share = whole * smoothstep(this.toPin - BEND.line, this.toPin + BEND.line, back);
    const { x, y, z } = slice;
    this.on(rear, rear.middle.z + rear.length / 2 - PHYSICS.trailer.kingpin - (back - this.toPin), slice);
    slice.x = lerp(x, slice.x, share);
    slice.y = lerp(y, slice.y, share);
    slice.z = lerp(z, slice.z, share);
    slice.yaw += wrapAngle(this.rearYaw - this.frontYaw) * whole * smoothstep(this.toPin - BEND.way, this.toPin + BEND.way, back);
    const last = half(rear);
    slice.aside = lerp(size.aside, last.aside, share);
    slice.up = lerp(size.up, last.up, share);
    return slice;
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
