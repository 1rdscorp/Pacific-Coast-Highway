/**
 * Drives any vehicle along the road, in either direction, in the right-hand lane. Used by auto-drive
 * and by the full-route test. It only sees what a driver would: position, heading, speed, the road and the weather.
 */
import type { Conditions } from '../conditions/Conditions';
import { PHYSICS } from '../config/physics';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { DriveInput } from '../input/Input';
import type { RoadPath, RoadPoint } from '../map/RoadPath';
import { Caution } from './Caution';
import { planSpeeds } from './speedPlan';
import type { Handling, Outside } from './Vehicle';

/** How a vehicle is driven: the settings under `autopilot` in config/physics.ts, and for the truck its own. */
export type Manner = typeof PHYSICS.autopilot;

/** It can find its way back to the road from this far away, metres. */
const REACH = 120;

export class Autopilot {
  /** +1 heads along the route, -1 back. */
  direction: 1 | -1 = 1;
  private readonly speeds: Record<1 | -1, Float32Array>;
  private readonly caution: Caution;

  constructor(readonly road: RoadPath, private readonly handling: Handling) {
    this.caution = new Caution(handling.manner);
    this.speeds = { [1]: planSpeeds(road, 1, handling.manner), [-1]: planSpeeds(road, -1, handling.manner) };
  }

  /** Call it whenever it takes the wheel from somebody else, with the way to go: +1 along the route, -1 back. It slows down from the speed that it finds. */
  begin(direction: 1 | -1): void {
    this.direction = direction;
    this.caution.begin();
  }

  /**
   * Call it once per frame, before `drive`: the weather, how high the vehicle is above the sea, how fast it goes, and which lamps are on. Without this the road is
   * dry and the day is clear.
   */
  look(dt: number, conditions: Conditions, height: number, speed: number, headlights: Outside['headlights']): void {
    this.caution.look(dt, conditions, height, speed, headlights);
  }

  /** Map position, heading and speed in; pedal and wheel positions out. */
  drive(x: number, z: number, heading: number, speed: number, out: DriveInput): void {
    out.throttle = out.brake = out.steer = 0;
    out.handbrake = false;
    out.steering = 'auto';
    out.pedals = 'real';
    out.reverse = 'brake';
    out.retarder = 0;
    const at = this.road.locate(x, z, REACH);
    if (!at) {
      out.handbrake = true;
      return;
    }
    const { laneCenter, steerResponse, steerAhead, lookAhead, returnAngle, returnSpeed, pedal, coasting, brake, retarder } = this.handling.manner;
    const way = this.direction;
    const here = this.road.at(at.s, point);
    const bend = here.curvature * way;
    /** Metres to the right of where it wants to be, which is the middle of the lane or, with a trailer, further out in a bend. */
    const off = at.d * way - laneCenter + Math.sign(bend) * this.handling.wide(bend);
    // slowly round a bend the nose points a little outwards, because the rear wheels cut the corner; fast, the tail hangs out
    const { rearAxle, rearSlip } = this.handling;
    const banking = PHYSICS.world.gravity * this.road.value(way > 0 ? 'slope_r' : 'slope_l', at.s); // positive leans the car to the left
    const turned = wrapAngle(heading - here.heading - (way < 0 ? Math.PI : 0)) + bend * rearAxle - rearSlip * (speed * speed * bend + banking);
    const coming = this.road.at(clamp(at.s + way * speed * steerAhead, 0, this.road.length), further).curvature * way;

    // a critically damped line back to the middle of the lane, on top of the bend itself
    const firm = steerResponse / Math.max(speed, 4);
    const aim = clamp((-off * firm) / 2, -returnAngle, returnAngle);
    const curvature = coming / (1 - coming * laneCenter) + 2 * firm * (aim - turned);
    out.steer = this.handling.steerFor(curvature, speed * speed * curvature + banking);

    const allowed = this.caution.most(Math.min(this.speedAt(at.s), this.speedAt(at.s + way * speed * lookAhead)));
    const target = Math.abs(off) > 2.5 || Math.abs(turned) > 0.6 ? Math.min(allowed, returnSpeed) : allowed;
    const slack = target - speed;
    if (retarder && slack < 0) out.retarder = clamp(-slack * retarder, 0, 1);
    if (target < 0.5 && Math.abs(speed) < 1) out.handbrake = true;
    else if (slack < -coasting) out.brake = clamp((-slack - coasting) * brake, 0, 1);
    else if (out.retarder === 0) out.throttle = clamp(pedal.steady + pedal.uphill * Math.max(0, here.grade * way) + pedal.catchUp * slack, 0, pedal.most);
  }

  /** Planned speed at `s` for the current direction on a dry road on a clear day, m/s. */
  speedAt(s: number): number {
    const v = this.speeds[this.direction];
    const f = clamp(s / this.road.spacing, 0, v.length - 1);
    const i = Math.min(Math.floor(f), v.length - 2);
    return lerp(v[i]!, v[i + 1]!, f - i);
  }
}

const point = {} as RoadPoint;
const further = {} as RoadPoint;
