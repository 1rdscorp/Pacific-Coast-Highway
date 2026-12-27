/**
 * Something stands in the lane that will not move by itself: the player's vehicle, or a wreck. They stop behind it, wait a while, sound the horn, and then drive around it: on their own side of the road
 * if there is room, otherwise on the other side, when nobody comes and one sees far enough.
 */
import { TRAFFIC } from '../../config/traffic';
import { clamp } from '../../core/math';
import { Blocker } from '../Blocker';
import type { Driver } from '../Driver';
import { canStop, DEAD_END, lets, type Passing, standsBeyond, standsOnWay, staysFree, waiting } from '../gaps';
import type { Highway } from '../Highway';
import { MIDDLE } from '../Lane';
import type { Sight } from '../Sight';
import { begin } from './backUp';

const { next, desperate, lets: LEAST, speed: SLOWLY } = TRAFFIC.blocked;
/** Space that they keep to it at the side, at least, and to the edge of the road, metres. */
const ASIDE = 0.6;
const EDGE = 0.25;
/** The rear axle, and that of a trailer, comes across later than the front one. For every metre that it is behind it they keep so much more space, if there is room, and at least the second share of that. */
const LATER = [0.12, 0.04] as const;
/** Whoever has waited for long is content with this share of that space. What the rear axles need comes on top of it all the same. Not so with an axle so far behind, metres: a long trailer would brush against it. */
const SQUEEZES = 0.5;
const TRAILER = 8;
/** The road has to be wide enough so many metres before and after it. */
const BESIDE = 10;
/** Whoever still rolls goes around it without stopping if it has stood there for so many seconds. */
const LASTS = 8;
/** They look at it from so far away, metres; and whoever keeps a stretch clear for others (gaps.ts) from there. */
const LOOKS = 60;
const FAR = 120;
/** Within this share of the way sideways the corner of the vehicle has to be clear of it. */
const CLEARS = 0.7;
/**
 * The way sideways, metres of road: at least, and seconds of driving, and `wide` for every metre to the side and `trails` for every metre that the last axle comes behind. When there is not so much room before the thing, `tight` is as sharp as a car can turn, and
 * `rider` a motorcycle. Whoever has waited for long, because nobody lets him back up, `shunts`: with some more turns of the steering wheel one gets out of there as well. And the way back into the lane,
 * which begins so many metres after the end of the thing.
 */
const SWINGS = { least: 7, seconds: 1.5, wide: 3, trails: 0.6, tight: 2.6, rider: 1.6, shunts: 1.6 };
const BACK = { after: 3, metres: 22 };
/** From this much more than that before the thing on the way sideways begins, metres. */
const NEAR = 1.5;
/** Something else may stand in the other lane so soon after it that one has to weave through between them. For that one needs one's own length and so many metres. */
const WEAVES = 10.5;
/** Whoever has to back up first does so by this much more than he needs, metres. */
const ROOM = 0.4;
/** Within the lane: the speed past something that one hardly has to move over for, m/s, so much less for every metre, and from so many metres on the turn signal is used. */
const SMALL = { speed: 13, perMetre: 6, signals: 0.9 };
/** Right after somebody has shown that it works, for so many seconds, the next ones trust that nobody comes, and are content with the first of the shorter views. */
const SHOWN = 15;
/** Seconds that somebody needs to get going, and what those who come towards them drive, m/s. */
const STARTS = 2.5;
const THEY = 16;
/** Nobody goes around something when somebody stands so close after it that he could not get back into the lane with all of his length and so many metres. */
const RETURNS = 10;
/**
 * Somebody is over the line, and one who comes towards him leaves him so much more room than it takes to get back, metres. After so many seconds without getting any further he does not wait for him any
 * more.
 */
const LEAVES = 2;
const WAITS = 25;
/** When both have stood nose to nose for so many seconds, the one who is in his own lane backs up. */
const NOSE_TO_NOSE = 3;
/** Whoever is held up on the way around something looks after so many seconds what he can do about it. */
const HELD = 2;

const passing: Passing = { past: 0, begins: 0, still: 0, over: 0 };

/** Behind something that stands: is it time to go around it? Ten times a second. `far`: he keeps a stretch before it clear, or has set off from there. */
export function considerRound(c: Driver, it: Blocker, index: number, road: Highway, sight: Sight, far: boolean): void {
  const gap = c.toThing;
  if (gap > (far ? FAR : LOOKS) || it.stood < 1 || c.shifting) return;
  const end = endOf(road, it, c);
  const y = beside(c, road, it, end);
  if (y === null || end > c.lane.length - DEAD_END) return;
  const crosses = y - c.half < 0;
  const aside = Math.abs(y - c.y);
  const metres = Math.max(SWINGS.least, c.speed * SWINGS.seconds, aside * SWINGS.wide + c.trails * SWINGS.trails);
  const begins = metres * CLEARS + NEAR; // so far before it he swings out
  if ((crosses || aside > SMALL.signals) && standsBeyond(road, c, end, c.long + RETURNS)) return; // it stands in a queue itself, on either side of which there is no way back into the lane
  if (crosses) {
    // the queue behind makes one nervous, and once somebody has shown that it works the next ones follow soon
    const patience = it.passed < 60 ? next : Math.max(next, c.me.patience - waiting(road, c, index));
    const rolls = c.speed > 1;
    if (rolls ? it.stood < LASTS && it.passed > 60 : c.tired < patience) return;
    if (lets(road, c, FAR)) return;
    const way = end - c.x + returns(c);
    const takes = way / SLOWLY + (rolls ? 0 : STARTS);
    const [first, last] = desperate;
    passing.past = end;
    passing.begins = gap - begins;
    passing.still = end - c.x + c.long + WEAVES;
    passing.over = c.half - y + ASIDE + LATER[1] * c.trails;
    if (!staysFree(road, c, way, c.tired > first[0] ? Math.min(LEAST, takes) : takes, passing)) return;
    const view = c.tired > last[0] ? last[1] : c.tired > first[0] || it.passed < SHOWN ? first[1] : way + (way / SLOWLY) * THEY;
    if (sight.along(c.lane, c.x, view) < view) return;
  }
  if (gap > begins) { // not yet: he only slows down for it, or waits until those before him have gone
    if (c.leader !== it) return;
    c.slowAt = it.rear - metres * CLEARS;
    c.slowTo = pace(c, y);
    c.comes = true;
    return;
  }
  const tightest = aside * (c.kind.drives === 'motorcycle' ? SWINGS.rider : c.tired > desperate[1][0] ? SWINGS.shunts : SWINGS.tight);
  if (gap < tightest * CLEARS) { // he stands too close to it to get out
    if (c.stood > 1) begin(c, tightest * CLEARS + ROOM - gap);
    return;
  }
  it.passed = 0;
  c.passes = it;
  c.passTo = end;
  c.begin('round');
  if (crosses || aside > SMALL.signals) c.signal = y < c.y ? 'left' : 'right';
  c.slowAt = c.x;
  c.slowTo = pace(c, y);
  c.shift(y, clamp(gap / CLEARS, tightest, metres));
}

/** On the way around it. */
export function goRound(c: Driver, road: Highway): void {
  const it = c.passes!;
  if (c.claims !== MIDDLE) { // not on the way back yet
    if (it.speed > 0.5 && c.x < (it.rear + it.front) / 2) { // it drives off, and we are not even beside its middle: let it go, and fall in behind it
      c.slowTo = Math.max(0, it.speed - 3);
      if (it.rear - c.x > 5 + 0.8 * c.speed) back(c);
      return;
    }
    c.passTo = Math.max(c.passTo, endOf(road, it, c));
    c.slowTo = Math.max(pace(c, c.claims), it.speed + 4);
    if (c.rear > c.passTo + BACK.after) back(c);
    else if (Math.min(c.stood, c.busy) > HELD && c.leader && !c.meets) {
      if (!(c.leader instanceof Blocker)) between(c, c.leader as Driver, road);
      else if (inLane(c.leader, c)) alsoRound(c, c.leader, road);
    }
  } else if (c.stood > HELD && c.y < c.half && c.gap > c.me.stands + (MIDDLE - c.y) * SWINGS.tight * CLEARS) back(c); // held up over the line, and there is room to try again
  else if (!c.shifting || c.stood > HELD) { // there, or something else stands before him by now
    c.shifting = false;
    c.claims = c.y;
    c.passes = null;
    c.signal = 'off';
    c.begin('drive');
  }
}

/** On the way past it on the right he is held up by somebody who has parked there meanwhile: he goes between them, if there is room. */
function between(c: Driver, parked: Driver, road: Highway): void {
  const y = parked.left - ASIDE - c.half;
  const [, right] = road.sides(c.passes!, c.passTo, 0);
  if (parked.task === 'stand' && y < c.y && y - c.half > right + EDGE) c.shift(y, Math.max((c.y - y) * SWINGS.tight, c.gap / CLEARS));
}

/** Somebody could not get past it in the middle of his lane. */
const inLane = ({ left, right }: Blocker, { half }: Driver): boolean => left < MIDDLE + half && right > MIDDLE - half;

/** Beside the first thing he finds another one in his way, too far from it to belong to it and too close to go back into the lane between them: he passes both. */
function alsoRound(c: Driver, it: Blocker, road: Highway): void {
  const end = endOf(road, it, c);
  const y = beside(c, road, c.passes!, end);
  if (y === null) return;
  const aside = Math.abs(y - c.y);
  c.passTo = end;
  c.shift(y, Math.max(aside * SWINGS.tight, c.gap / CLEARS));
}

/**
 * Somebody comes towards him who is over the line, because he drives around something, or has not got back into his lane after that. He leaves him the room to do so, and backs up when he already stands too
 * close. Gives the place where he stops for that, or infinity.
 */
export function letBy(c: Driver, other: Driver): number {
  if (other.left > 0 || c.left < 0) return Infinity;
  const end = other.passes ? other.passTo : other.thing?.front ?? other.x;
  const place = c.lane.length - end - returns(other) - LEAVES;
  if (place < c.x && Math.min(c.stood, other.stood) > NOSE_TO_NOSE) begin(c, c.x - place);
  return c.stuck < WAITS && canStop(c, place) ? place : Infinity;
}

/** From the end of something on it takes so many metres to be back in the lane. */
const returns = ({ long }: Driver): number => long + BACK.after + BACK.metres;
/** Where he is past it. Between two things that stand in his lane there has to be room to get back into it and to stop before the second one, or both count as one; and the same if he cannot weave through. */
const endOf = (road: Highway, it: Blocker, c: Driver): number => road.endOf(it, c.half, returns(c) + c.swing + c.me.stands, c.long + WEAVES);

/** Slowly on the wrong side of the road. But whoever only has to move over a little in his lane hardly slows down. */
const pace = ({ half }: Driver, y: number): number => (y < half ? SLOWLY : Math.max(SLOWLY, SMALL.speed - SMALL.perMetre * Math.abs(y - MIDDLE)));

function back(c: Driver): void {
  c.shift(MIDDLE, clamp((c.gap - c.me.stands) / CLEARS, Math.abs(MIDDLE - c.y) * SWINGS.tight, BACK.metres));
  if (c.signal !== 'off') c.signal = c.y < MIDDLE ? 'right' : 'left';
  c.slowAt = Infinity;
}

/** Where one can pass it, metres to the right of the centreline: rather on one's own side of the road. Null if there is no room anywhere. */
function beside(c: Driver, road: Highway, it: Blocker, end: number): number | null {
  const { lane, half, sweep } = c;
  // in a bend the tail comes in, towards the thing or away from it
  const cuts = lane.bend((it.rear + end) / 2) * sweep;
  const space = ASIDE + LATER[0] * c.trails;
  const [left, right] = road.sides(it, end, 2 * (half + space) + Math.abs(cuts));
  const least = ASIDE * (c.tired > desperate[0][0] && c.trails < TRAILER ? SQUEEZES : 1) + LATER[1] * c.trails;
  const inner = left - half - Math.max(0, cuts);
  if (inner - space - half >= 0) return inner - space;
  const outer = right + half + Math.max(0, -cuts);
  let [edge, other] = [Infinity, Infinity];
  for (let x = it.rear - BESIDE; x <= end + BESIDE; x += lane.road.spacing) {
    edge = Math.min(edge, lane.edge(x));
    other = Math.min(other, lane.road.edge(lane.s(x), -lane.way));
  }
  const outermost = edge - EDGE - half;
  if (outer + least <= outermost) {
    const y = Math.min(Math.max(outer + space, MIDDLE), outermost);
    if (!standsOnWay(road, c, y, end + c.long + WEAVES)) return y;
  }
  const innermost = EDGE + half - other;
  return inner - least >= innermost ? Math.max(inner - space, innermost) : null;
}
