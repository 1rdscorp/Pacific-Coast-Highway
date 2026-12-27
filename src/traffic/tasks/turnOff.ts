/** Off the highway into a side road, and out of one onto it: always with the turn signal, and across the other lane only when nobody comes there. */
import { TRAFFIC } from '../../config/traffic';
import { Blocker } from '../Blocker';
import type { Chance } from '../Chance';
import type { Driver } from '../Driver';
import { comesUp, gapBehind, onHighway, standsIn, staysFree } from '../gaps';
import type { Highway } from '../Highway';
import { MIDDLE } from '../Lane';
import { blockedAt } from '../onTrack';
import type { SideRoad, SideRoads } from '../SideRoads';
import type { Surroundings } from '../Surroundings';
import { begin } from './backUp';

const { signal, reach, sideRoads: { corner, along, crosses, waits } } = TRAFFIC;
/** They think about it so far ahead, metres. */
const LOOKS = [90, 400] as const;
/** Whoever is slower than the first number, m/s, can still do it so many metres before the corner: he may have had to drive around something right before it. */
const SLOW = { from: 8, looks: 25 };
/** So close to the ends of the stretch where traffic lives nobody turns off, metres: whoever comes in there does it at full speed and has not seen that somebody crosses his lane. */
const ENTERS = 600;
/** From so many metres after the corner on nobody has to be warned any more, and that far before the end of the way they stop. */
const ROUND = 12;
const ENDS = 2;
/** Those who turn left stop with the bumper this far before the corner, metres. */
const BEFORE = 1;
/** Whoever still creeps along there, slower than this, m/s, can stop until he is so many metres into the corner: his nose is not over the centreline yet. */
const LATE = { speed: 2, metres: 1.2 };
/** Somebody who comes out waits with the front axle so far from the middle of the highway, metres: his bumper is then just before the line. */
const WAITS = 5.8;
/** Metres of the other lane that somebody needs who crosses it. */
const NEEDS = 16;
/** From so far before the corner on they see whether something stands in the way, metres; and they turn only if there is room in the side road for all of the vehicle and so many metres more. */
const SEES = 60;
const CLEARS = 14;
/** Somebody who turns left and could stop before the corner only by braking harder than this, m/s^2, goes on: a moment ago the player was far enough away. */
const GOES_ON = 2.5;
/** After so many seconds before the corner they give it up and drive on. At the last side road before the closed end nothing is won by that, and somebody who comes out may need a minute for it. */
const PATIENCE = { usual: 20, last: 75 };
/** There the player before them may wait or roll along for so many seconds before they drive around him: whoever does that is soon too close to the corner to turn off. */
const FOLLOWS = 20;
/**
 * Whoever stands half on the highway for so many seconds, because something has come into his way since he has begun to turn, backs up; and so does whoever waits to come out and keeps somebody from driving
 * around something, by so many metres.
 */
const HELD = 5;
const GIVES = 9;
/** Nobody backs up into the lane when somebody will be there within so many seconds. */
const BACKS = 4;

/** While driving along: does the way lead into the next side road? Everybody asks himself that once for every one. Traffic lives around the place `middle` of the route. */
export function considerTurn(c: Driver, sideRoads: SideRoads, chance: Chance, middle = c.s): void {
  const road = sideRoads.next(c.lane, c.x + (c.speed < SLOW.from ? SLOW.looks : LOOKS[0]), c.x + LOOKS[1]);
  if (!road || road === c.passedBy) return;
  c.passedBy = road;
  if (!road.takes(c)) return;
  // friends stay together, and nobody meets anybody else in there. But where the highway is closed everybody has to get off it
  const far = Math.abs(c.lane.s(road.tracks[c.way].off.at) - middle) > reach.lives - ENTERS;
  if (!road.last(c.lane) && (far || c.party || road.coming.length || road.leaving.length || chance.next() >= TRAFFIC.sideRoads.turnsOff)) return;
  c.sideRoad = road;
  c.track = road.tracks[c.way].off;
  road.leaving.push(c);
  c.begin('turnOff');
}

export function turnOff(c: Driver, road: Highway, sideRoads: SideRoads, around: Surroundings): void {
  const track = c.track!;
  const sideRoad = c.sideRoad!;
  const bumper = track.at + c.nose; // the front axle leaves the lane there
  const left = sideRoad.left(c.lane);
  const away = bumper - c.x;
  const blocked = away < SEES ? blockedAt(road, c, track, around) : Infinity;
  const last = sideRoad.last(c.lane);
  // something stands in the lane before the corner: he looks how he gets past that first, and at the corner after that
  if (away > 0 && c.leader === c.thing && c.thing && !c.meets && c.toThing < away && !(last && c.thing.stood < FOLLOWS)) {
    passBy(c, sideRoads);
    c.passedBy = null;
    return;
  }
  if (away > 0 || (away > -LATE.metres && c.speed < LATE.speed)) {
    const taken = blocked < bumper + c.long + CLEARS || sideRoad.coming.length > 0;
    if ((taken && !last) || (c.stuck > (last ? PATIENCE.last : PATIENCE.usual) && away < 2 * BEFORE)) {
      passBy(c, sideRoads);
      return;
    }
    c.slowAt = bumper;
    c.slowTo = corner;
    if (away < Math.max(signal.atLeast, signal.before * c.speed)) c.signal = left ? 'left' : 'right';
    const spare = away - BEFORE > c.speed ** 2 / (2 * GOES_ON) || c.speed < 1 ? crosses.player : 0;
    const holds = taken || (left && !staysFree(road, c, away + NEEDS, away / Math.max(c.speed, corner) + (c.speed < 1 ? crosses.standing : crosses.rolling), null, spare));
    c.stopAt = holds ? bumper - BEFORE : Infinity;
    return;
  }
  c.stopAt = Math.min(track.far - ENDS, blocked - c.me.stands);
  if (away < -ROUND) {
    c.signal = 'off';
    c.slowTo = along;
  }
  if (c.speed > 0.1) return;
  if (onHighway(c)) {
    if (c.stuck > HELD && (c.stuck > PATIENCE.usual || !comesUp(road, c, BACKS))) begin(c, c.x - bumper + BEFORE);
  } else if (track.far - c.x < c.long) { // at home
    c.begin('stand');
    c.stays = Infinity;
    c.starts = false;
  }
}

/** He leaves the side road alone and drives on along the highway. */
export function passBy(c: Driver, sideRoads: SideRoads): void {
  sideRoads.leave(c);
  c.stopAt = c.slowAt = Infinity;
  c.signal = 'off';
  c.begin('drive');
}

/** Puts somebody at the end of the side road, where he stands until it is time to come out into this lane. */
export function waitInside(c: Driver, sideRoad: SideRoad): void {
  c.sideRoad = sideRoad;
  c.track = sideRoad.tracks[c.way].on;
  sideRoad.coming.push(c);
  c.x = c.track.far + c.nose;
  c.y = c.track.side(c.track.far);
  c.speed = 0;
  c.settle();
  c.stays = Infinity;
  c.begin('stand');
}

export function startOut(c: Driver): void {
  c.starts = c.occupied = true;
  c.begin('comeOut');
}

export function comeOut(c: Driver, road: Highway, sideRoads: SideRoads, around: Surroundings): void {
  const track = c.track!;
  const axle = c.x - c.nose;
  const left = c.sideRoad!.left(c.lane);
  const line = track.before(WAITS) + c.nose;
  const blocked = blockedAt(road, c, track, around);
  c.slowAt = -Infinity;
  if (c.claims === MIDDLE) { // on the way into the lane
    c.slowTo = corner;
    if (track.has(axle - c.trails)) {
      c.stopAt = blocked - c.me.stands;
      if (c.stuck > HELD && track.has(axle)) {
        c.claims = c.y;
        begin(c, c.x - line);
      }
      return;
    }
    c.signal = 'off';
    c.stopAt = c.slowAt = Infinity;
    sideRoads.leave(c);
    c.begin('drive');
    return;
  }
  c.slowTo = along;
  c.stopAt = Math.min(line, blocked - c.me.stands);
  if (line - c.x < signal.atLeast) c.signal = left ? 'left' : 'right';
  if (c.stuck > HELD && c.meets && !(c.leader instanceof Blocker) && (c.leader as Driver).task === 'round') {
    begin(c, GIVES);
    return;
  }
  if (c.x < line - 1 || c.speed > 0.3 || c.busy < waits) return;
  // there has to be room for him in the lane, or he would stand across the other one
  if (blocked < Infinity || standsIn(road, c, track.at - c.long, track.at + c.nose + c.long)) return;
  if (gapBehind(road, c) < c.me.room || (left && !staysFree(road, c, NEEDS, crosses.standing, null, crosses.player))) return;
  c.claims = MIDDLE;
  c.stopAt = Infinity;
  c.stuck = c.want = 0;
}
