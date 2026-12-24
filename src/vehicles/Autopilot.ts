/**
 * Drives any vehicle along the road, in either direction, in the right-hand lane. Used by auto-drive
 * and by the full-route test. It only sees what a driver would: position, heading, speed and the road.
 */
import { PHYSICS } from '../config/physics';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { DriveInput } from '../input/Input';
import type { RoadPath, RoadPoint } from '../map/RoadPath';
import { planSpeeds } from './speedPlan';
import type { Handling } from './steering';

/** Seconds of travel it looks ahead when choosing its speed. */
const LOOK_AHEAD = 0.6;
/** It can find its way back to the road from this far away, metres. */
const REACH = 120;

export class Autopilot {
  /** +1 heads along the route, -1 back. */
  direction: 1 | -1 = 1;
  private readonly speeds: Record<1 | -1, Float32Array>;

  constructor(readonly road: RoadPath, private readonly handling: Handling) {
    this.speeds = { [1]: planSpeeds(road, 1), [-1]: planSpeeds(road, -1) };
  }

  /** Map position, heading and speed in; pedal and wheel positions out. */
  drive(x: number, z: number, heading: number, speed: number, out: DriveInput): void {
    out.throttle = out.brake = out.steer = 0;
    out.handbrake = false;
    const at = this.road.locate(x, z, REACH);
    if (!at) {
      out.handbrake = true;
      return;
    }
    const { laneCentre, steerResponse, returnAngle, returnSpeed, throttle } = PHYSICS.autopilot;
    const way = this.direction;
    /** Metres to the right of the middle of the lane, and radians clockwise of the road. */
    const off = at.d * way - laneCentre;
    const here = this.road.at(at.s, point);
    const bend = here.curvature * way;
    // in a bend only the rear axle points exactly along the road; the nose points a little outwards
    const turned = wrapAngle(heading - here.heading - (way < 0 ? Math.PI : 0)) + bend * this.handling.rearAxle;

    // a critically damped line back to the middle of the lane, on top of the bend itself
    const firm = steerResponse / Math.max(speed, 4);
    const aim = clamp((-off * firm) / 2, -returnAngle, returnAngle);
    const curvature = bend / (1 - bend * laneCentre) + 2 * firm * (aim - turned);
    out.steer = clamp(curvature / this.handling.sharpestTurn(speed), -1, 1);

    const allowed = Math.min(this.speedAt(at.s), this.speedAt(at.s + way * speed * LOOK_AHEAD));
    const target = Math.abs(off) > 2.5 || Math.abs(turned) > 0.6 ? Math.min(allowed, returnSpeed) : allowed;
    const slack = target - speed;
    if (target < 0.5 && Math.abs(speed) < 1) out.handbrake = true;
    else if (slack > 0) out.throttle = clamp(slack * 0.35, 0, throttle);
    else out.brake = clamp((-slack - 0.4) * 0.3, 0, 1);
  }

  /** Planned speed at `s` for the current direction, m/s. */
  speedAt(s: number): number {
    const v = this.speeds[this.direction];
    const f = clamp(s / this.road.spacing, 0, v.length - 1);
    const i = Math.min(Math.floor(f), v.length - 2);
    return lerp(v[i]!, v[i + 1]!, f - i);
  }
}

const point = {} as RoadPoint;
