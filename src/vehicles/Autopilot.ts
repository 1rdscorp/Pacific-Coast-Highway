/**
 * Drives any vehicle along the road, in either direction, in the right-hand lane. Used by auto-drive
 * and by the full-route test. It only sees what a driver would: position, heading, speed, the road, the weather, and who is ahead.
 */
import type { Conditions } from '../conditions/Conditions';
import { PHYSICS } from '../config/physics';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { DriveInput } from '../input/Input';
import type { RoadPath, RoadPoint } from '../map/RoadPath';
import type { GuardrailSpan } from '../map/types';
import type { Ahead } from '../traffic/types';
import { Caution } from './Caution';
import { Following } from './Following';
import { Joining, type Lookout } from './Joining';
import { firmness, gently, returnsAt, steersBack } from './Rehearsal';
import { planSpeeds, type Walk } from './speedPlan';
import type { Handling, Outside, Signal } from './Vehicle';

/** How a vehicle is driven: the settings under `autopilot` in config/physics.ts, and for the truck its own. */
export type Manner = typeof PHYSICS.autopilot;

/** It can find its way back to the road from this far away, metres. */
const REACH = 120;
/** It cares for others who are no further ahead than this, metres. */
const LOOKS = 300;
/** Behind somebody it brakes as soon as it is this much too fast, m/s. */
const ROLLS = 0.15;
/** Beside its lane, where it has to wait, it slows down by so much, m/s^2; and slower than this it stands, m/s. */
const HALTS = 2;
const STANDS = 0.4;

export interface Others extends Lookout {
  /** Tells who is ahead in the lane at `d`, metres to the right of the centreline, for somebody whose front bumper is at `s` and who goes that `way` at this speed, m/s. */
  ahead(s: number, d: number, way: 1 | -1, reach: number, speed: number): Ahead | null;
}

export class Autopilot {
  /** +1 heads along the route, -1 back. */
  direction: 1 | -1 = 1;
  /** Who else is on the road. */
  others: Others | null = null;
  /** The one that is ahead, if anybody is. */
  ahead: Ahead | null = null;
  /** The lever of the transfer case of a 4x4 is its business, too. */
  shifts = true;
  private readonly speeds: Record<1 | -1, Float32Array>;
  private readonly caution: Caution;
  private readonly following: Following;
  private readonly joining: Joining;

  constructor(readonly road: RoadPath, private readonly handling: Handling, rails: readonly GuardrailSpan[] = [], walks: readonly Walk[] = []) {
    this.caution = new Caution(handling.manner);
    this.following = new Following(handling.manner);
    this.joining = new Joining(road, handling, rails);
    this.speeds = { [1]: planSpeeds(road, 1, handling.manner, walks), [-1]: planSpeeds(road, -1, handling.manner, walks) };
  }

  /** Call it whenever it takes the wheel from somebody else, with the way to go: +1 along the route, -1 back. It slows down from the speed that it finds. */
  begin(direction: 1 | -1): void {
    this.direction = direction;
    this.caution.begin();
    this.joining.begin();
  }

  /** It has come to the end of its road. */
  arrived(x: number, z: number): boolean {
    const at = this.road.locate(x, z, REACH);
    return !!at && (this.direction > 0 ? this.road.length - at.s : at.s) < this.handling.manner.stopBeforeEnd + 6;
  }

  /** What to tell the player while it stands beside its lane: it waits for a gap in the traffic, and for how many seconds already, or something is in its way that will not go away. Null when there is nothing to tell. */
  get waits(): 'gap' | 'way' | null {
    const { state, room } = this.joining;
    return state !== 'waits' || room === 'free' ? null : room === 'blocked' ? 'way' : 'gap';
  }
  get waited(): number {
    return this.joining.waited;
  }

  /** The turn signal that it needs. */
  get signal(): Signal {
    return this.joining.signal;
  }

  /**
   * Call it once per frame, before `drive`: the weather, how high the vehicle is above the sea, how fast it goes, and which lamps are on. Without this the road is
   * dry and the day is clear.
   */
  look(dt: number, conditions: Conditions, height: number, speed: number, headlights: Outside['headlights']): void {
    this.caution.look(dt, conditions, height, speed, headlights);
    this.joining.pass(dt);
  }

  /** Map position, heading and speed in; pedal and wheel positions out. */
  drive(x: number, z: number, heading: number, speed: number, out: DriveInput): void {
    out.throttle = out.brake = out.steer = 0;
    out.handbrake = false;
    out.steering = 'auto';
    out.pedals = 'real';
    out.reverse = 'brake';
    out.retarder = 0;
    this.ahead = null;
    const at = this.road.locate(x, z, REACH);
    if (!at) {
      this.joining.begin();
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
    const points = wrapAngle(heading - here.heading - (way < 0 ? Math.PI : 0));
    const turned = points + bend * rearAxle - rearSlip * (speed * speed * bend + banking);
    const coming = this.road.at(clamp(at.s + way * speed * steerAhead, 0, this.road.length), further).curvature * way;

    const { joining, others, handling: { manner: { joins } } } = this;
    if (others) joining.update(at.s, at.d, off, points, bend, speed, way, others);
    const along = coming / (1 - coming * laneCenter);
    if (joining.state === 'waits') { // as far beside its lane as it was, but no further than the ground there goes
      const { half } = this.handling;
      const place = clamp(joining.beside, half - this.road.edge(at.s, -way), this.road.edge(at.s, way) - half);
      this.hold(along + steersBack(at.d * way - place, turned, firmness(steerResponse, speed), returnAngle), speed, banking, here.grade * way, out);
      return;
    }
    const swings = joining.state === 'goes';
    const back = steersBack(off, turned, firmness(swings ? joins.response : steerResponse, speed), swings ? joining.angle : returnAngle);
    const curvature = along + (swings ? clamp(back, -gently(joins.sideways, speed), gently(joins.sideways, speed)) : back);
    out.steer = this.handling.steerFor(curvature, speed * speed * curvature + banking);

    const { caution, following } = this;
    const free = caution.most(Math.min(this.speedAt(at.s), this.speedAt(at.s + way * speed * lookAhead)));
    const ahead = (this.ahead = this.others?.ahead(at.s + way * this.handling.nose, way * laneCenter, way, LOOKS, speed) ?? null);
    const allowed = Math.min(free, following.most(ahead, speed, caution.wet));
    /** It goes by the one ahead, and not by the road. */
    const behind = allowed < free;
    const target = Math.min(allowed, returnsAt(returnSpeed, off, turned, swings));
    const slack = target - speed;
    if (retarder && slack < 0) out.retarder = clamp(-slack * retarder, 0, 1);
    if (following.waiting) out.reverse = 'selector'; // or a foot that rests on the brake would mean: go backwards
    else if (target < 0.5 && Math.abs(speed) < 1 && !behind) out.handbrake = true;
    else if (slack < 0 && (behind || slack < -coasting)) out.brake = clamp((-slack - (behind ? ROLLS : coasting)) * brake, 0, 1);
    else if (out.retarder === 0) out.throttle = clamp(pedal.steady + pedal.uphill * Math.max(0, here.grade * way) + pedal.catchUp * slack, 0, pedal.most);
    if (!ahead) return;
    if (behind) out.brake = following.brake(ahead, speed, out.brake, -here.grade * way);
    if (out.brake) out.throttle = 0;
  }

  /** Beside its lane it comes to a stop, along the road if it still rolls, and stands there with the foot on the brake. */
  private hold(curvature: number, speed: number, banking: number, uphill: number, out: DriveInput): void {
    const stands = Math.abs(speed) < STANDS;
    if (stands) out.reverse = 'selector'; // or the foot on the brake would mean: go backwards
    else out.steer = this.handling.steerFor(curvature, speed * speed * curvature + banking);
    out.brake = clamp((HALTS + PHYSICS.world.gravity * Math.max(0, stands ? Math.abs(uphill) : -uphill)) / this.handling.manner.follows.hardest, 0, 1);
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
