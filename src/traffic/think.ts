/**
 * What a driver thinks ten times a second: how hard to press which pedal, and where in the lane to be. He would like to do several things at once, like keeping his speed, not touching the one in front, and
 * stopping at the end of a pullout. The one that takes the most braking counts. Whatever takes longer than a moment, like pulling over, stands in tasks/.
 */
import { PHYSICS } from '../config/physics';
import { TRAFFIC } from '../config/traffic';
import { clamp } from '../core/math';
import { Blocker } from './Blocker';
import type { Chance } from './Chance';
import type { Driver } from './Driver';
import { follow } from './follow';
import type { Highway } from './Highway';
import { keepLane } from './keepLane';
import type { Leader } from './Memory';
import type { Surroundings } from './Surroundings';

const G = PHYSICS.world.gravity;
const { sway, bends, brakeLamps, guardian, wet, night, bumped } = TRAFFIC;
const { surfaces: { asphalt }, traffic: { rolling, pulls } } = PHYSICS;
/** The drag of rolling wheels as a share of the weight. */
export const ROLLS = asphalt.rolling + rolling.driving;
/** Whoever is too fast slows down by no more than this without need, m/s^2. */
const EASES = 3;
/** What somebody takes the brakes to be able to do who drives so fast in fog that he can just stop within what he sees, m/s^2, and the seconds until he does. */
const TRUSTS = 3.4;
const TAKES = 1.5;
/** With less than this share of the hardest braking it still feels like an ordinary stop. Beyond it one brakes a little harder than it takes. */
const FIRM = 0.5;
const FIRMER = 1.3;
/** From this share of the hardest braking on the guardian (see the settings) takes over, and stops so close behind the other one, metres. */
const LAST = { share: 0.95, gap: 0.4 };
/** A driver judges the place of the one in front wrongly by no more than this, metres. */
const WRONG = 3;
/** Nobody creeps up behind somebody who stands. Slower than `from`, m/s, one just stops with `near` metres more than the usual gap, and slower than `at` with `far` more. */
const CREEPS = { from: 1.2, near: 0.8, at: 0.4, far: 2 };
/** Slower than `from`, m/s, one stops with even braking instead of creeping up for ever, as soon as that takes more than `least`, m/s^2. */
const STOPS = { least: 0.7, from: 5 };
/** Slower than `from`, m/s, one brakes no harder than `brakes`, m/s^2, or what it takes to stop `gap` metres behind the other one. */
const ROLLED = { from: 4, brakes: 3.5, gap: 1 };
/** Behind something that rolls slower than this, m/s, one expects that it stops. */
const SLOW = 4;
/** The highway is closed so many metres before the ends of the map (RoadsideClosures.ts): there everybody stops. A place where one has to stop counts from so far away on, metres. */
const CLOSED = 24;
const LOOKS = 250;
/** So close to where he wants to stop a driver is there, metres. */
const THERE = 0.3;
/** For a corner one slows down with this share of the usual braking, and looks so many seconds ahead. */
const GENTLE = 0.8;
const AHEAD = 0.3;
/** Somebody who only takes the foot off the pedal slows down by about this, m/s^2; in a heavy vehicle the engine brakes as well. */
const COASTS = 0.5;
const HEAVY = { from: 9000, brakes: 1.1 };

/** What the vehicle can do at this moment, m/s^2: what it is held back by, the pull that its driver uses, and the hardest braking. */
const can = { drag: 0, pull: 0, brake: 0 };

export function think(c: Driver, index: number, road: Highway, around: Surroundings, chance: Chance, dt: number): void {
  if (c.task === 'stand' || c.task === 'wait') { // with the foot on the brake, if there is one
    c.want = -c.me.brake;
    c.brake = c.starts;
    c.leader = null;
    return;
  }
  road.ahead(c, index);
  if (c.task === 'back') {
    c.brake = c.speed > -0.1;
    return;
  }
  c.speedWave = chance.wander(c.speedWave, dt, sway.speedSeconds);
  c.gapWave = chance.wander(c.gapWave, dt, sway.gapSeconds);
  c.sideWave = chance.wander(c.sideWave, dt, sway.sideSeconds);
  can.brake = c.most * (1 - (1 - asphalt.wet.grip * wet.brakes) * around.wet);
  const free = alone(c, around);
  let want = Math.min(free, corner(c), stop(c, free));
  // the next thing that stands on the road, whoever is between
  if (c.thing && c.thing !== c.leader && !c.comes) want = Math.min(want, behind(c, free, c.toThing - (c.task === 'round' ? 0 : c.swing), 0, 0));
  if (c.leader && !(c.comes && c.leader === c.thing)) want = follows(c, c.leader, free, want);
  c.want = Math.max(want < -can.brake ? -guardian : -can.brake, Math.min(want, can.pull));

  // brake lamps: not for what the engine does by itself
  const coasts = COASTS + can.drag + (c.mass > HEAVY.from ? HEAVY.brakes : 0);
  c.brake = c.speed < 0.2 ? c.want < 0.2 : c.brake ? c.accel < -coasts + 0.15 : c.accel < -coasts - 0.1;
  c.place = keepLane(c, road);
}

/** How fast this driver would like to go at a place of the lane, on a dry day. */
export const wish = (c: Driver, x: number): number => Math.min(c.lane.limit(x) * c.me.straight, c.lane.pace(x) * c.me.bends);

/** What he would do on an empty road. */
function alone(c: Driver, around: Surroundings): number {
  const { me, lane, speed } = c;
  const look = Math.max(4, speed * bends.ahead);
  let pace = Math.min(wish(c, c.x), wish(c, c.x + look)) * (1 + sway.speed * c.speedWave) * (1 - (1 - wet.speed) * around.wet) - (around.dark ? night : 0);
  const trust = (TRUSTS * can.brake) / c.most;
  pace = Math.min(pace, Math.sqrt(2 * trust * around.sight * me.sees + (trust * TAKES) ** 2) - trust * TAKES);
  if (c.bumped > 0) pace = Math.min(pace, bumped.speed);
  if (c.slowAt < Infinity) pace = Math.min(pace, Math.sqrt(c.slowTo ** 2 + 2 * me.brake * GENTLE * Math.max(0, c.slowAt - c.x)));
  can.drag = G * (lane.grade(c.x) + ROLLS) + (c.drag * speed * speed) / c.mass;
  const spare = (pulls * c.power) / (c.mass * Math.max(speed, 3)) - can.drag;
  can.pull = Math.max(0.05, Math.min(me.accel, spare));
  const free = speed <= pace ? can.pull * (1 - (speed / Math.max(pace, 0.1)) ** 4) : Math.max(-EASES, (pace * pace - speed * speed) / (1.8 * look));
  return spare < 0 ? Math.min(free, spare) : free;
}

/** For a corner that he has to take slowly. */
function corner({ speed, slowTo, slowAt, x, me }: Driver): number {
  if (slowAt === Infinity) return Infinity;
  const takes = (speed * speed - slowTo * slowTo) / (2 * Math.max(0.5, slowAt - x - AHEAD * speed));
  return takes > me.brake * GENTLE ? -takes : Infinity;
}

/** For the place where he wants to stop, or has to. */
function stop({ speed, stopAt, track, lane, x, me }: Driver, free: number): number {
  const left = Math.min(stopAt, track ? Infinity : lane.length - CLOSED) - x;
  if (left > LOOKS) return Infinity;
  return left < THERE ? -me.brake : speed < STOPS.from ? halt(speed, left) : follow(speed, free, STOPPING, left, 0, 0);
}

/** Behind somebody at this distance, who drives like this. */
function behind({ speed, me }: Driver, free: number, room: number, theirs: number, up: number): number {
  taste.accel = can.pull;
  taste.brake = me.brake;
  taste.stands = me.stands;
  taste.gap = me.gap;
  return follow(speed, free, taste, room, theirs, up);
}

/** Behind the one in front, or before somebody who comes towards him. `want` is what he would do without that one. */
function follows(c: Driver, leader: Leader, free: number, want: number): number {
  const { me, speed, meets, gap } = c;
  const real = meets ? -Math.abs(leader.speed) : leader.speed;
  let [theirs, up, room] = [real, 0, gap];
  if (!meets) {
    const seen = leader.memory.recall(me.reacts);
    theirs = seen.speed;
    up = seen.accel;
    room = gap + Math.min(seen.rear - leader.rear, WRONG);
  }
  room *= Math.exp(sway.gap * c.gapWave);
  // room to swing out around something that may stay there: whoever stands right behind it cannot get past any more
  const keep = leader instanceof Blocker && !meets && c.task !== 'round' ? c.swing * clamp(1 - real / SLOW, 0, 1) : 0;
  want = Math.min(want, behind(c, free, room - keep, theirs, up));
  // brake lamps: he reckons that the one in front will stop, and brakes for the place where that will be
  if (up < -brakeLamps.from) want = Math.min(want, (-brakeLamps.more * speed * speed) / (2 * Math.max(0.3, room - 0.7 * me.stands - (theirs * theirs) / (2 * up))));
  const left = gap - keep;
  if (real < 0.5 && speed < STOPS.from) want = Math.min(want, halt(speed, left - me.stands));
  if (theirs < 0.5 && speed < CREEPS.from && left < me.stands + (speed < CREEPS.at ? CREEPS.far : CREEPS.near)) want = Math.min(want, -STOPS.least);
  const closing = speed - Math.max(real, 0);
  if (closing <= 0) return want;
  const needs = (closing * closing) / (2 * Math.max(0.2, left - 0.5 * me.stands * Math.min(1, speed / 8)));
  if (needs > FIRM * can.brake) want = Math.min(want, -FIRMER * needs);
  // at the end of a stop nobody stamps on the brake because he has come a little closer than he likes
  if (speed < ROLLED.from) want = Math.max(want, -Math.max(ROLLED.brakes, (closing * closing) / (2 * Math.max(0.2, gap - ROLLED.gap))));
  const last = (closing * closing) / (2 * Math.max(0.15, gap - LAST.gap));
  return last > LAST.share * can.brake ? -Math.min(1.1 * last, guardian) : Math.max(want, -can.brake);
}

/** Braking evenly for a place that is so far ahead. While it takes less than `STOPS.least` there is no hurry. */
function halt(speed: number, room: number): number {
  const takes = (speed * speed) / (2 * Math.max(room, 0.1));
  return takes > STOPS.least ? -takes : Infinity;
}

const taste = { accel: 0, brake: 0, stands: 0, gap: 0 };
/** For a place where one wants to stop, such as the end of a pullout. */
const STOPPING = { accel: 1.5, brake: 1.6, stands: 0.3, gap: 0.6 };
