/**
 * Into a pullout and out of it again. Slow drivers let a queue pass there, as the law wants it, and others stop to look at the sea. Whoever leaves waits for a gap, with the turn signal on, and pulls out onto
 * the road. The same waiting and pulling out ends the way out of a side road.
 */
import { TRAFFIC } from '../../config/traffic';
import { LONG, type Driver } from '../Driver';
import { ALONG, gapBehind, occupied, playerFollows } from '../gaps';
import type { Highway } from '../Highway';
import { MIDDLE } from '../Lane';
import type { Pullout, Pullouts } from '../Pullouts';
import type { Setting } from '../Setting';
import { begin } from './backUp';

const { yields, signal, visits, merge, bumped } = TRAFFIC;
/** Somebody looks for a pullout this far ahead, metres. */
const LOOKS = [110, 700] as const;
/** A queue: nobody in it is further behind the one in front than this many seconds, and metres. */
const QUEUE = { seconds: 3.5, least: 12 };
/** Nobody thinks of a stop who is slower than the first number already, and whoever is slower than the second one stands, m/s. */
const ROLLS = 5;
const STANDS = 0.3;
/** Into the pullout at this speed, m/s, over so many metres. */
const ENTERS = 9;
const SWINGS = 26;
/** Seconds between getting back in and wanting to go, and between stopping for others and wanting to go. */
const READY = 9;
const PAUSE = 2;
/** Nobody stops in a pullout in which the player stands, or so close to it, metres. */
const NEAR = 10;
/** Whoever is held up for so many seconds on the way into the pullout, because something stands before him, makes the best of it. */
const HELD = 4;
/** Whoever stands so many seconds after he has begun to pull out, with the front axle still further from the centreline than this, metres, gives it up for the moment. */
const STUCK = 4;
const OUTSIDE = 4;
/** With less room than this to the one who stands before him nobody can pull out behind him, metres. */
const TIGHT = { car: 9, long: 17, trailer: 20.8 };
/** The way back into the lane, metres: for a car, for something long, and seconds of driving. */
const JOINS = { car: 15, long: 26, seconds: 3 };
/**
 * Whoever stands half in the lane behind somebody who is parked, for so many seconds, steers out around him as sharply as it takes: at least so many metres of road for every metre to the side. Within the share
 * `clears` of that he is past the corner of the other one, so he needs so much room before him, and when he has to back up for that he does so by `spare` metres more. If after so many seconds none of that has
 * helped, because somebody stands close behind him, the other one is `asked` to drive on.
 */
const GETS_OUT = { after: 2, sharp: 2.6, clears: 0.7, spare: 0.4, asked: 30 };
/** He gets past somebody who stands beside the lane with so much space to him, metres. */
const SPACE = 0.4;

/** While driving along: is there a reason to stop at the next pullout? Every two seconds. */
export function considerPullout(c: Driver, index: number, { road, pullouts, sideRoads, chance, around: { dark } }: Setting): void {
  if ((c.looksIn -= TRAFFIC.think) > 0) return;
  c.looksIn = 2;
  const place = pullouts.next(c.way, c.x + LOOKS[0], c.x + LOOKS[1]);
  if (!place || c.speed < ROLLS) return;
  if (c.bumped > 0) { // to see what has happened to the bumper
    if (enter(c, road, place, pullouts, 0.5 + 0.5 * chance.next())) {
      c.stays = chance.between(bumped.seconds);
      c.getsOut = true;
    }
    return;
  }
  if (sideRoads.trapped(c)) { // at the closed end of the highway he would only stand in the lane
    if (enter(c, road, place, pullouts, 1)) c.stays = Infinity;
    return;
  }
  if (c.me.yieldsTo < Infinity && c.gap > 4 * c.speed && queue(c, index, road) >= c.me.yieldsTo) {
    if (enter(c, road, place, pullouts, 0.8 + 0.2 * chance.next())) c.stays = 0;
  } else if (place !== c.asked) {
    c.asked = place;
    const mate = place.guests.find((g) => g.party && g.party === c.party);
    if (!mate && chance.next() >= visits.share * (dark ? visits.atNight : 1)) return;
    if (enter(c, road, place, pullouts, 0.4 + 0.6 * chance.next())) c.stays = mate ? mate.stays : chance.between(visits.seconds);
  }
}

function enter(c: Driver, road: Highway, place: Pullout, pullouts: Pullouts, eager: number): boolean {
  const spot = pullouts.spot(place, c, SWINGS, eager);
  if (!spot || spot.enter < c.x + LOOKS[0] * 0.8 || occupied(road, c, place.from - NEAR, place.to + NEAR)) return false;
  c.slowAt = spot.enter;
  c.slowTo = ENTERS;
  c.standsAt = spot.stop;
  c.standsBeside = spot.y;
  pullouts.enter(place, c);
  c.begin('pullOver');
  return true;
}

/** How many are close behind each other behind this driver. The player counts for several: he has no other way past. */
function queue(c: Driver, index: number, road: Highway): number {
  const list = road.on(c.way);
  let last = c;
  let count = 0;
  for (let k = index + 1; k < list.length; k++) {
    const other = list[k]!;
    if (other.task !== 'drive') continue;
    if (last.rear - other.x > Math.max(QUEUE.least, QUEUE.seconds * other.speed)) break;
    last = other;
    count++;
  }
  return count + (playerFollows(road, c, QUEUE.seconds) ? yields.player : 0);
}

/** On the way into the pullout. Until he swings out of the lane he looks whether the place is still free. */
export function pullOver(c: Driver, road: Highway, pullouts: Pullouts): void {
  const { from, to } = c.pullout!;
  const swings = c.claims === c.standsBeside;
  if (c.speed < 0.1 && (c.x > c.standsAt - 1 || (c.stuck > HELD && c.left > ALONG))) { // there, or as far as he gets
    c.shifting = false;
    c.standsAt = c.x;
    c.claims = c.y;
    c.signal = 'off';
    c.begin('stand');
    c.starts = c.stays === 0;
    if (c.starts) c.stays = PAUSE;
    return;
  }
  if (swings ? c.stuck > HELD : c.speed < STANDS || occupied(road, c, from - NEAR, to + NEAR)) { // back to what drivers do on the road when something is in the way
    pullouts.leave(c);
    c.shifting = false;
    c.claims = c.y;
    c.stopAt = c.slowAt = Infinity;
    c.signal = 'off';
    c.begin('drive');
    return;
  }
  if (c.slowAt - c.x < Math.max(signal.atLeast, signal.before * c.speed)) c.signal = 'right';
  if (!swings && c.x >= c.slowAt - 1) c.shift(c.standsBeside, SWINGS);
  if (swings && c.x > c.slowAt + SWINGS * 0.4) c.stopAt = c.standsAt;
  if (c.shifting || c.stopAt === Infinity) return;
  c.signal = 'off';
  if (c.stays === 0 && c.standsAt - c.x > SWINGS && gapBehind(road, c) > c.me.room) { // the queue has gone past already: it rolls on
    c.starts = true;
    pullOut(c, pullouts);
  }
}

/** Standing there. Most get out for a while. */
export function stand(c: Driver): void {
  c.stays -= TRAFFIC.think;
  c.signal = c.bumped > 0 ? 'both' : 'off';
  if (c.track && c.busy < READY) return; // whoever has come home gets out after a moment
  c.occupied = c.starts || c.stays < READY || !c.getsOut || c.busy < READY;
  c.starts ||= c.stays < READY / 3;
  if (c.stays > 0) return;
  c.bumped = 0;
  c.starts = c.occupied = true;
  c.begin('wait');
}

/** The turn signal is on: out into the lane as soon as there is a gap. Until then nobody else takes his place in the pullout. */
export function waitForGap(c: Driver, road: Highway, pullouts: Pullouts): void {
  c.signal = c.y > MIDDLE ? 'left' : 'right';
  if (c.busy < merge.signals || occupied(road, c, c.x - 1, c.x + joinsWithin(c))) return;
  const other = boxedIn(road, c);
  if (!other) {
    if (gapBehind(road, c) > c.me.room) pullOut(c, pullouts);
  } else if (c.left < ALONG) getOut(c, other, road, pullouts); // he has got stuck on the way out, and keeps the lane from others
}

/** Somebody else stands so close before him that he cannot get out behind him, or null. Pullouts.ts keeps such places clear, but whoever was held up on the way in may stand anywhere. */
function boxedIn(road: Highway, c: Driver): Driver | null {
  const needs = c.trailer ? TIGHT.trailer : c.long > LONG ? TIGHT.long : TIGHT.car;
  return road.on(c.way).findLast((o) => o !== c && parked(o) && o.x > c.x && o.rear < c.x + needs && o.left < c.right && o.right > c.left) ?? null;
}

const parked = ({ task }: Driver): boolean => task === 'stand' || task === 'wait';

/**
 * He stands behind somebody who is parked, too far to the right to get past him, and at least his tail is still in the lane: something has come into his way while he pulled over. He steers out around the other
 * one, and backs up first if he is too close. Gives the place where he waits for a gap to do that, or infinity.
 */
export function getOut(c: Driver, other: Driver, road: Highway, pullouts: Pullouts): number {
  const aside = c.y - MIDDLE;
  if (!parked(other) || aside <= 0 || other.left < MIDDLE + c.half + SPACE || c.stood < Math.min(GETS_OUT.after, c.busy)) return Infinity;
  const sharpest = aside * GETS_OUT.sharp;
  const gap = other.rear - c.x;
  if (gap < sharpest * GETS_OUT.clears) {
    if (c.stuck > GETS_OUT.asked) other.stays = Math.min(other.stays, READY);
    pullouts.leave(c);
    begin(c, sharpest * GETS_OUT.clears + GETS_OUT.spare - gap);
  } else if (gapBehind(road, c) > c.me.room) pullOut(c, pullouts, Math.max(sharpest, Math.min(gap / GETS_OUT.clears, joinsWithin(c))));
  return c.x;
}

/** The way back into the lane from a standstill, metres. */
const joinsWithin = ({ long }: Driver): number => (long > LONG ? JOINS.long : JOINS.car);

function pullOut(c: Driver, pullouts: Pullouts, metres = Math.max(joinsWithin(c), JOINS.seconds * c.speed)): void {
  pullouts.leave(c);
  c.begin('join');
  c.signal = 'left';
  c.stopAt = c.slowAt = Infinity;
  c.shift(MIDDLE, metres);
}

export function join(c: Driver): void {
  if (c.shifting) {
    if (c.busy < STUCK || c.speed > STANDS) return;
    // somebody has stopped right in front of him
    c.shifting = false;
    c.claims = c.y;
    if (c.y > OUTSIDE) { // and he keeps the lane from others
      c.begin('wait');
      return;
    }
  }
  c.signal = 'off';
  c.starts = false;
  c.begin('drive');
}
