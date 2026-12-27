/**
 * How a vehicle stands on the road. Its front axle runs along the line that the driver steers, the rear axle follows it like the end of a stick, and so does the axle of a trailer behind the hitch.
 * That is how real ones cut a corner, turn their nose into a pullout and swing their tails. Everything is in MAP coordinates.
 */
import { type Quaternion, Vector3 } from 'three';
import { lerp } from '../core/math';
import type { RoadPoint } from '../map/RoadPath';
import type { Driver } from './Driver';
import { stand } from './poseOnRoad';

/** Before it is seen for the first time it comes along so many metres, in such steps, until all its axles are where they would be. */
const RUN_UP = 45;
const STEP = 0.75;
/** Backwards a driver has the vehicle and its trailer straight on the way behind him within about so many metres. */
export const STRAIGHTENS = 4;
/** A front axle that has moved less than this in a tick stands, metres. */
const MOVED = 1e-4;
/** Places of the axles: x and z of the front one, the rear one, and that of the trailer. */
const [FRONT, REAR, TRAILER] = [0, 2, 4] as const;

export class Rig {
  /** The axles after the last tick, and after the one before. */
  private readonly now = new Float64Array(6);
  private readonly before = new Float64Array(6);
  /** From the front axle to the rear one, and from the hitch back to the axle of the trailer, metres. */
  private readonly base: number;
  private readonly bar: number;
  /** From the front axle back to the hitch. */
  private readonly hitch: number;
  /** How far the way of the front axle points away from where the vehicle points, radians to the left. */
  steer = 0;

  constructor(private readonly driver: Driver) {
    const { kind, trailer } = driver;
    this.base = kind.axles[0]! - kind.axles[kind.axles.length - 1]!;
    this.hitch = trailer ? kind.axles[0]! - kind.hitch!.z : 0;
    this.bar = trailer ? trailer.kind.hitch!.z : 1;
  }

  /** It has come along the lane like this for long. */
  settle(): void {
    const { now, before, driver, base, hitch, bar } = this;
    const { lane } = driver;
    const from = driver.x - driver.nose - RUN_UP;
    this.lead(from - STEP);
    const [x, z] = [now[FRONT]!, now[FRONT + 1]!];
    this.lead(from);
    let [dx, dz] = [(now[FRONT]! - x) / STEP, (now[FRONT + 1]! - z) / STEP];
    if (Math.hypot(dx, dz) < 0.5) { // that is before the beginning of the road, where all places are the same
      const { tx, tz } = lane.road.at(lane.s(from), here);
      [dx, dz] = [tx * lane.way, tz * lane.way];
    }
    now[REAR] = now[FRONT]! - dx * base;
    now[REAR + 1] = now[FRONT + 1]! - dz * base;
    now[TRAILER] = now[FRONT]! - dx * (hitch + bar);
    now[TRAILER + 1] = now[FRONT + 1]! - dz * (hitch + bar);
    for (let k = STEP; k <= RUN_UP; k += STEP) {
      this.lead(from + k);
      this.trail();
    }
    before.set(now);
  }

  /** The front bumper has gone on to where the driver says: everything else follows. Once per tick. */
  roll(): void {
    const { now, before } = this;
    before.set(now);
    this.lead(this.driver.x - this.driver.nose);
    const [dx, dz] = [now[FRONT]! - before[FRONT]!, now[FRONT + 1]! - before[FRONT + 1]!];
    if (Math.hypot(dx, dz) < MOVED) {
      now.set(before);
      return;
    }
    if (this.driver.speed < 0) {
      this.steer = 0;
      this.reverse(dx, dz);
      return;
    }
    const [ax, az] = [before[FRONT]! - before[REAR]!, before[FRONT + 1]! - before[REAR + 1]!];
    this.steer = Math.atan2(dx * az - dz * ax, dx * ax + dz * az);
    this.trail();
  }

  /** Puts the front axle on the line, this far along the lane or along the way into a side road. */
  private lead(x: number): void {
    this.line(x, onLine);
    this.now[FRONT] = onLine.x;
    this.now[FRONT + 1] = onLine.z;
  }

  private line(x: number, out: { x: number; z: number }): void {
    const { driver } = this;
    const { lane, track, strays } = driver;
    if (track?.has(x)) {
      track.point(x, out, strays * track.rest(x));
      return;
    }
    const p = lane.road.at(lane.s(x), here);
    // the axles of somebody who turns off are still in the lane when the first one is round the corner
    const d = lane.way * (track?.has(driver.x - driver.nose) ? track.side(track.at) + strays : driver.y);
    out.x = p.x - p.tz * d;
    out.z = p.z + p.tx * d;
  }

  /** The front axle has gone back by so much. A stick that is pushed folds up, and a driver steers against that: all axles go back with it, and bit by bit onto the line behind him. */
  private reverse(dx: number, dz: number): void {
    const { now, base, hitch, bar, driver } = this;
    const x = driver.x - driver.nose;
    const share = 1 - Math.exp(-Math.hypot(dx, dz) / STRAIGHTENS);
    this.line(x - base, onLine);
    push(now, now[FRONT]!, now[FRONT + 1]!, REAR, base, dx, dz, share);
    if (!driver.trailer) return;
    const back = hitch / base;
    this.line(x - hitch - bar, onLine);
    push(now, lerp(now[FRONT]!, now[REAR]!, back), lerp(now[FRONT + 1]!, now[REAR + 1]!, back), TRAILER, bar, dx, dz, share);
  }

  private trail(): void {
    const { now, base, hitch, bar, driver } = this;
    pull(now, now[FRONT]!, now[FRONT + 1]!, REAR, base);
    if (!driver.trailer) return;
    const back = hitch / base;
    pull(now, lerp(now[FRONT]!, now[REAR]!, back), lerp(now[FRONT + 1]!, now[REAR + 1]!, back), TRAILER, bar);
  }

  /** Where the vehicle is, `alpha` (0 to 1) of the way between the last two ticks: the origin of its model, and how it is turned. */
  pose(alpha: number, at: Vector3, turn: Quaternion): void {
    const { driver } = this;
    this.between(FRONT, alpha, front);
    this.between(REAR, alpha, rear);
    driver.twist = stand(driver, driver.kind.track, driver.lane.road, driver.track?.ground ?? null, rear, front, 0.5, this.middle(driver.nose + this.base / 2), at, turn);
  }

  /** The same for its trailer. */
  poseTrailer(alpha: number, at: Vector3, turn: Quaternion): void {
    const { driver, hitch, base, bar } = this;
    this.between(FRONT, alpha, front);
    this.between(REAR, alpha, rear);
    front.lerp(rear, hitch / base);
    this.between(TRAILER, alpha, rear);
    stand(driver.trailer!, driver.trailer!.kind.track, driver.lane.road, driver.track?.ground ?? null, rear, front, 0, this.middle(driver.nose + hitch + bar / 2), at, turn);
  }

  /** Metres along the route, about, of a place so far behind the front bumper. */
  private middle(back: number): number {
    const { lane, x, lag } = this.driver;
    return lane.s(x - lag - back);
  }

  private between(axle: number, alpha: number, out: Vector3): void {
    out.x = lerp(this.before[axle]!, this.now[axle]!, alpha);
    out.z = lerp(this.before[axle + 1]!, this.now[axle + 1]!, alpha);
  }
}

/** Moves the rear end of a stick of this length along behind its front end, which is at (x, z) now. */
function pull(points: Float64Array, x: number, z: number, rear: number, length: number): void {
  const dx = points[rear]! - x;
  const dz = points[rear + 1]! - z;
  const back = length / Math.hypot(dx, dz);
  points[rear] = x + dx * back;
  points[rear + 1] = z + dz * back;
}

/** The same backwards: its rear end goes along by (dx, dz), and this share of the way towards `onLine`. */
function push(points: Float64Array, x: number, z: number, rear: number, length: number, dx: number, dz: number, share: number): void {
  points[rear] = lerp(points[rear]! + dx, onLine.x, share);
  points[rear + 1] = lerp(points[rear + 1]! + dz, onLine.z, share);
  pull(points, x, z, rear, length);
}

const here = {} as RoadPoint;
const onLine = { x: 0, z: 0 };
const [front, rear] = [new Vector3(), new Vector3()];
