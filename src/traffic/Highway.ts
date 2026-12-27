/** Who is where on the road, and what is in whose way. */
import { clamp } from '../core/math';
import type { Obstacle } from '../physics/obstacle';
import type { RoadPath } from '../map/RoadPath';
import { Blocker } from './Blocker';
import type { Driver } from './Driver';
import { Lane, MIDDLE } from './Lane';
import { crossed } from './onTrack';
import type { Ahead } from './types';

/** Nobody looks further ahead than this, metres. */
const LOOKS = 260;
/** Space to either side that they want beside something, metres. */
const ASIDE = 0.25;
/** Something further than this from where it was in the last frame is something else, metres. */
const SAME = 8;
/**
 * Somebody comes who is a little over the line: until so many seconds before they meet nobody takes him for somebody who is in the way, if there is room to move over by so many metres, up to so close to the edge
 * of the road. By then one has done so (keepLane.ts). But whoever has a tail that comes in further than `long`, metres for a curvature of 1 per metre, may need that room himself.
 */
const MOVES_OVER = { seconds: 1.5, metres: 0.6, edge: 0.25, long: 10 };
/** Whoever is on the way back into his lane clears something that stands in the other one, or whoever goes to the left somebody who is parked, if he has so many metres for every metre that he still has to go sideways. */
const WEAVES = 1.5;
/** Whoever has driven around something is back in his lane so many metres after its end. */
const RETURNS = 30;
/** Half of what the player's vehicle takes from the road from side to side, with some space. What begins more than `OWN` behind its front is its own bodywork, or beside it. Metres. */
const PLAYER = 1.35;
const OWN = 0.5;
/** So many seconds before the player gets there whoever crosses his lane has to be out of it. Slower than the second number, m/s, he does not drive on towards somebody who is in it. */
const SPARE = 1.5;
const CREEPS = 5;
/** What is slower than this stands, m/s, whichever way it rocks on its springs. */
const STANDS = 0.3;
/** Two vehicles that overlap by less than this stand bumper to bumper, metres. Something that is further behind the front bumper is beside us. */
const BESIDE = 1.5;

/** One of these things, as both lanes see it. `own`: it is the player's vehicle, or a trailer that is joined to it. */
export interface Thing { south: Blocker; north: Blocker; middle: number; seen: boolean; own: boolean }

export class Highway {
  readonly south: Lane;
  readonly north: Lane;
  /** Those who drive along the route, and those who come back, each sorted: the first one is furthest ahead. */
  private readonly drivers: Record<1 | -1, Driver[]> = { [1]: [], [-1]: [] };
  /** Those who are over the centreline, or are about to be. */
  readonly strays: Driver[] = [];
  readonly things: Thing[] = [];

  constructor(road: RoadPath) {
    this.south = new Lane(road, 1);
    this.north = new Lane(road, -1);
  }

  lane(way: 1 | -1): Lane {
    return way > 0 ? this.south : this.north;
  }

  on(way: 1 | -1): readonly Driver[] {
    return this.drivers[way];
  }

  add(driver: Driver): void {
    const list = this.drivers[driver.way];
    let k = list.length;
    while (k > 0 && list[k - 1]!.x < driver.x) k--;
    list.splice(k, 0, driver);
  }

  remove(driver: Driver): void {
    const list = this.drivers[driver.way];
    const k = list.indexOf(driver);
    if (k >= 0) list.splice(k, 1);
  }

  clear(): void {
    this.drivers[1].length = this.drivers[-1].length = this.strays.length = this.things.length = 0;
  }

  /** After everybody has moved. */
  sort(): void {
    this.strays.length = 0;
    for (const way of WAYS) {
      const list = this.drivers[way];
      for (let k = 0; k < list.length; k++) {
        const driver = list[k]!;
        let j = k;
        for (; j > 0 && list[j - 1]!.x < driver.x; j--) list[j] = list[j - 1]!;
        list[j] = driver;
        if (driver.left < 0) this.strays.push(driver);
      }
    }
  }

  /** Once per frame: what is on the road besides the traffic. */
  see(dt: number, obstacles: readonly Obstacle[]): void {
    const { things } = this;
    for (const thing of things) thing.seen = false;
    for (const it of obstacles) {
      const middle = (it.from + it.to) / 2;
      let thing: Thing | null = null;
      for (const one of things) if (!one.seen && Math.abs(one.middle - middle) < Math.min(SAME, thing ? Math.abs(thing.middle - middle) : SAME)) thing = one;
      const fresh = !thing;
      if (!thing) things.push(thing = { south: new Blocker(this.south), north: new Blocker(this.north), middle, seen: true, own: false });
      thing.seen = true;
      thing.own = it.own === true;
      thing.middle = middle;
      thing.south.update(dt, it, fresh);
      thing.north.update(dt, it, fresh);
    }
    for (let k = things.length - 1; k >= 0; k--) if (!things[k]!.seen) things.splice(k, 1);
  }

  /** Looks for whoever or whatever is in the way of this driver, who is the `index`th in his lane, and tells him. */
  ahead(driver: Driver, index: number): void {
    const { x, y, claims, half, way, lane, task } = driver;
    // his nose has to get through there. His tail follows it, also when it still sticks out to the side
    const [left, right] = [Math.min(y, claims) - half, Math.max(y, claims) + half];
    const list = this.drivers[way];
    driver.leader = driver.thing = null;
    driver.gap = driver.toThing = Infinity;
    driver.meets = false;
    for (let k = index - 1; k >= 0; k--) {
      const other = list[k]!;
      if (other.x - x > LOOKS + other.long) break;
      const sameWay = driver.track?.leaves && other.track === driver.track; // one behind the other into the side road
      if (!sameWay && (other.left - ASIDE > right || other.right + ASIDE < left)) continue;
      if (task === 'join' && (other.task === 'stand' || other.task === 'wait') && other.left > MIDDLE + half) continue; // it steers clear of him
      // on the way around something he goes to the left past somebody who is parked
      if (task === 'round' && other.task === 'stand' && claims + half + ASIDE < other.left && other.rear - x > (right + ASIDE - other.left) * WEAVES) continue;
      driver.leader = other;
      driver.gap = (sameWay ? other.x - other.long : other.rear) - x; // round the corner the distance along the lane tells nothing
      break;
    }
    const comesBack = task === 'round' && claims === MIDDLE;
    for (const thing of this.things) {
      const it = way > 0 ? thing.south : thing.north;
      const gap = it.rear - x;
      const swings = lane.bend(it.rear) * driver.swings; // to the left in a bend to the right
      const misses = it.left - ASIDE > right - Math.min(0, swings) || it.right + ASIDE < left + movesOver(driver, it, gap) - Math.max(0, swings);
      if (comesBack && it.stood > 0 && it.right + ASIDE < MIDDLE - half && gap > (it.right + ASIDE - left) * WEAVES) continue;
      if ((driver.passes && it.front <= driver.passTo + 0.5) || gap < -BESIDE || gap > LOOKS || misses) continue;
      if (gap < driver.toThing && it.stood > 0) {
        driver.thing = it;
        driver.toThing = gap;
      }
      if (gap > driver.gap) continue;
      driver.leader = it;
      driver.gap = gap;
      driver.meets = it.speed < -STANDS;
    }
    // somebody of the other direction: who is over the line himself has to look at all of them, and who comes back in time needs not
    for (const other of left < 0 ? this.drivers[-way as 1 | -1] : this.strays) {
      if (other.way === way) continue;
      const gap = lane.length - other.x - x;
      // a long one may have its nose past us and in its lane again, but not yet its tail
      if (gap > driver.gap || gap < -(left < 0 ? BESIDE : Math.max(BESIDE, other.long)) || gap > LOOKS || -other.right - ASIDE > right || -other.left + ASIDE < left) continue;
      if (task === 'round' && gap > driver.passTo - driver.rear + RETURNS) continue;
      driver.leader = other;
      driver.gap = gap;
      driver.meets = true;
    }
  }

  /**
   * Whatever else stands close behind the far end of a thing belongs to it, like a tractor to its trailer: so far that goes along the lane. What somebody who is `half` as wide would touch in the middle of his
   * lane is close within `close` metres, and anything else within `beside` metres.
   */
  endOf(it: Blocker, half: number, close: number, beside: number): number {
    let end = it.front;
    for (let again = true; again;) {
      again = false;
      for (const thing of this.things) {
        const other = it.lane === this.south ? thing.south : thing.north;
        const reach = other.left < MIDDLE + half && other.right > MIDDLE - half ? close : beside;
        if (other.front <= end || other.rear > end + reach || other.rear < it.rear - reach || other.speed < -1) continue;
        end = other.front;
        again = true;
      }
    }
    return end;
  }

  /** From where to where all of that takes up the road, metres to the right of the centreline. Between two things that are `room` metres apart one can drive through, so they do not belong together. */
  sides(it: Blocker, end: number, room: number): readonly [left: number, right: number] {
    sides[0] = it.left;
    sides[1] = it.right;
    for (let again = true; again;) {
      again = false;
      for (const thing of this.things) {
        const { front, rear, left, right } = it.lane === this.south ? thing.south : thing.north;
        if (front < it.rear || rear > end || left > sides[1] + room || right < sides[0] - room || (left >= sides[0] && right <= sides[1])) continue;
        sides[0] = Math.min(sides[0], left);
        sides[1] = Math.max(sides[1], right);
        again = true;
      }
    }
    return sides;
  }

  /**
   * The nearest that is in the way of somebody outside the traffic, whose front is at `s` along the route and whose middle is `d` metres to the right of the centreline. Null if the road is free for `reach` metres.
   * Whoever crosses his lane does not come towards him, and does not count at all if he will be gone in good time before somebody gets there who goes at this `speed`, m/s.
   */
  nearest(s: number, d: number, way: 1 | -1, reach: number, speed = Infinity): Ahead | null {
    const lane = this.lane(way);
    const x = lane.s(s);
    const y = d * way;
    found.gap = reach;
    for (const other of this.drivers[way]) nearer(y, other.rear - x, other.left, other.right, other.speed, other.accel);
    for (const other of this.drivers[-way as 1 | -1]) {
      const gap = lane.length - other.x + other.lag - x;
      const crosses = other.track?.has(other.x - other.nose) === true;
      if (!crosses) nearer(y, gap, -other.right, -other.left, -other.speed, -other.accel);
      else if (gap < Math.max(speed, CREEPS) * (crossed(other, -y - PLAYER, PLAYER - y) + SPARE)) nearer(y, gap, -other.right, -other.left, 0, 0);
    }
    for (const thing of this.things) {
      const it = way > 0 ? thing.south : thing.north;
      nearer(y, it.rear - x, it.left, it.right, it.speed, it.accel);
    }
    return found.gap < reach ? found : null;
  }
}

/** So many metres further to the right this driver will be when somebody meets him who comes a little over the line. */
function movesOver({ task, sweep, speed, lane, x, y, half }: Driver, it: Blocker, gap: number): number {
  if (task !== 'drive' || sweep > MOVES_OVER.long || it.speed > -STANDS || gap < MOVES_OVER.seconds * (speed - it.speed)) return 0;
  return clamp(lane.edge(x) - MOVES_OVER.edge - half - y, 0, MOVES_OVER.metres);
}

const sides: [number, number] = [0, 0];
const found: Ahead = { gap: 0, speed: 0, acceleration: 0 };

/** Keeps this one if it is nearer than the last, and in the way of the player's vehicle with its middle at `y`. */
function nearer(y: number, gap: number, left: number, right: number, speed: number, acceleration: number): void {
  if (gap >= found.gap || gap < -OWN || left > y + PLAYER || right < y - PLAYER) return;
  found.gap = gap;
  found.speed = speed;
  found.acceleration = acceleration;
}

export const WAYS = [1, -1] as const;
