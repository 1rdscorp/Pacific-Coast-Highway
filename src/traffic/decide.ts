/** What a driver is up to, beyond the pedals: which task goes on, and what he tells the others with horn, hazard lights and high beams. Ten times a second, after thinking. */
import { TRAFFIC } from '../config/traffic';
import { Blocker } from './Blocker';
import type { Chance } from './Chance';
import type { Driver } from './Driver';
import { keepsClear, queues } from './gaps';
import type { Highway } from './Highway';
import { complain } from './lamps';
import type { Setting } from './Setting';
import type { SideRoads } from './SideRoads';
import { backUp, begin, considerRoom } from './tasks/backUp';
import { considerRound, goRound, letBy } from './tasks/goRound';
import { considerPullout, getOut, join, pullOver, stand, waitForGap } from './tasks/pullOver';
import type { Track } from './Track';
import { comeOut, considerTurn, passBy, turnOff } from './tasks/turnOff';

const { think, blocked, horns } = TRAFFIC;
/** Hazard lights come on for so many at the end of the road that is free, when they are slower than the first number, and go off above the second, m/s. */
const HAZARDS = { first: 2, on: 8, off: 10 };
/** Something that is slower than this stands, m/s, and whoever is still within so many metres of the same place has not got any further. */
const STANDS = 0.3;
const FURTHER = 3;
/** Somebody comes closer and closer to one who has stood for so many seconds: he backs up by so many metres. */
const STARTLED = 0.5;
const GIVES = 4;
/** Whoever has stopped to let the player in flashes his high beams for so many seconds: go ahead. */
const GO_AHEAD = 0.8;

export function decide(c: Driver, index: number, setting: Setting): void {
  const { road, pullouts, sideRoads, chance, around } = setting;
  c.busy += think;
  c.stood = c.speed < STANDS ? c.stood + think : 0;
  if (Math.abs(c.x - c.mark) < FURTHER && c.task !== 'stand') c.stuck += think;
  else {
    c.stuck = 0;
    c.mark = c.x;
  }
  const came = c.comes;
  c.comes = false;
  switch (c.task) {
    case 'drive': driveOn(c, index, setting, came); break;
    case 'pullOver': pullOver(c, road, pullouts); break;
    case 'stand': stand(c); break;
    case 'wait': waitForGap(c, road, pullouts); break;
    case 'join': join(c); break;
    case 'round': goRound(c, road); break;
    case 'turnOff':
      if (!c.leader || c.leader instanceof Blocker || !considerRoom(c, c.leader as Driver)) turnOff(c, road, sideRoads, around);
      break;
    case 'back':
      if (backUp(c, index, road) && c.track) again(c, c.track, sideRoads);
      break;
    case 'comeOut': comeOut(c, road, sideRoads, around); break;
  }
  c.reverse = c.task === 'back';
  hoot(c, road, chance);
  if (around.dark && around.player.dazzles && c.occupied) complain(c, road);
}

/** Most of the time: is there a reason to do something else? And what do others need of him? `came`: he was already on the way to go around something without a stop. */
function driveOn(c: Driver, index: number, setting: Setting, came: boolean): void {
  const { road, pullouts, sideRoads, sight, chance, courtesy } = setting;
  const { leader, thing } = c;
  c.tired = came ? Math.max(c.tired, c.stuck) : c.stuck;
  const mate = leader && !(leader instanceof Blocker) ? (leader as Driver) : null;
  let stop = courtesy.place(c, road);
  const gives = courtesy.gives(c, road);
  c.lets = stop < Infinity;
  if (gives) begin(c, gives);
  else if (c.lets) {
    if (c.stood === think) c.flashes = GO_AHEAD;
  } else if (c.meets) {
    if (mate) stop = letBy(c, mate);
    else if (leader && c.stood > STARTLED && leader.speed > -horns.towards && c.gap < horns.creeps * (c.speed - leader.speed)) begin(c, GIVES); // the player rolls back, and does not see him
  } else if (!mate || !considerRoom(c, mate)) {
    if (mate) stop = Math.min(stop, getOut(c, mate, road, pullouts));
    if (c.task !== 'drive') return;
    if (!thing) {
      considerPullout(c, index, setting);
      if (c.task === 'drive') considerTurn(c, sideRoads, chance, setting.middle);
    } else if (leader === thing || mate?.task === 'round') considerRound(c, thing, index, road, sight, came || c.stopAt < Infinity);
  }
  if (c.task !== 'drive') return;
  if (c.comes) c.stopAt = Infinity;
  else {
    c.slowAt = Infinity;
    c.stopAt = Math.min(stop, keepsClear(road, c, index));
  }
  c.bumped = Math.max(0, c.bumped - think);
  warn(c);
}

/** He has backed up in a junction: whoever comes out waits at the line again, and whoever wanted to turn off drives on, if he is back in the lane. */
function again(c: Driver, track: Track, sideRoads: SideRoads): void {
  if (!track.leaves) c.begin('comeOut');
  else if (track.has(c.x - c.nose)) c.begin('turnOff');
  else passBy(c, sideRoads);
}

/** Hazard lights for those behind: something stands on the road, or he has been hit and looks for a place to stop. */
function warn(c: Driver): void {
  const { leader } = c;
  const first = leader instanceof Blocker && !c.meets && Math.abs(leader.speed) < STANDS ? 1 : 0;
  c.inQueue = first || (leader && !(leader instanceof Blocker) && (leader as Driver).inQueue > 0 ? (leader as Driver).inQueue + 1 : 0);
  if (c.bumped > 0 || (c.inQueue && c.inQueue <= HAZARDS.first && c.speed < HAZARDS.on && c.gap < blocked.sees)) c.signal = 'both';
  else if (c.signal === 'both' && (!c.inQueue || c.speed > HAZARDS.off)) c.signal = 'off';
}

/**
 * The horn: for somebody who comes towards us in our lane, for a fright that the player gives us, and when the player stands in the way for too long. But not when he waits behind others himself, nor when we let
 * him in, nor when we are over the centreline ourselves, to turn off for example, and he keeps to his side of it.
 */
function hoot(c: Driver, road: Highway, chance: Chance): void {
  c.honks -= think;
  c.horn = c.honks > 0;
  if (c.honks > -horns.rests) return;
  const { leader } = c;
  if (!(leader instanceof Blocker) || c.lets || c.task === 'stand' || c.task === 'wait') return;
  if (c.left < 0 && leader.left + leader.right < 0) return;
  if (c.meets && leader.speed < -horns.towards && c.gap < horns.near * (c.speed - leader.speed)) {
    c.honks = horns.long;
    c.flashes = horns.flashes;
  } else if (c.meets && c.speed < 1 && c.gap < horns.creeps * (c.speed - leader.speed)) c.honks = horns.long;
  else if (c.want < -horns.fright && c.speed > horns.moving) c.honks = chance.between(horns.short);
  else if (c.task === 'drive' && !c.meets && c.speed < 1 && c.honks < -horns.again && Math.min(c.stood, leader.stood) > blocked.hoots * c.me.patience && !queues(road, c, leader)) c.honks = chance.between(horns.short);
}
