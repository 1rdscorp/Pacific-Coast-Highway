/** Somebody who has been hit lightly has the vehicle under control again, and drives on from where it is. After more than a brush he will stop at the next pullout. Whoever was parked stays there. */
import { TRAFFIC } from '../../config/traffic';
import type { Driver } from '../Driver';
import { ALONG } from '../gaps';
import { MIDDLE } from '../Lane';
import type { Setting } from '../Setting';
import { wish } from '../think';

const { looks, seconds } = TRAFFIC.bumped;
/** Whoever is within so many metres of the middle of the lane just drives on. From further away he pulls back into it over so many metres, and standing beside it he waits for a gap first. */
const NEAR = 0.6;
const RETURNS = { least: 12, seconds: 2.5 };
const ROLLS = 2;
/** Further than this over the centreline nobody just drives on, metres. */
const WRONG = -0.5;
/** Space to the one in front and to the one behind, metres. */
const SPACE = 1;
/** Whoever has been out of a parked vehicle for so many seconds does not sit in it when it is bumped. */
const OUT = 60;

export function goOn(c: Driver, s: number, d: number, speed: number, bumped: boolean, { road, pullouts, chance }: Setting): boolean {
  const { lane, kind } = c;
  const x = lane.s(s) + kind.ahead;
  const y = d * lane.way;
  if (y < WRONG || y + kind.width / 2 > lane.edge(x)) return false;
  const beside = y > MIDDLE + NEAR;
  for (const other of road.on(lane.way)) {
    if (other !== c && other.rear < x + SPACE && other.x > x - c.long - SPACE && other.left < y + c.half && other.right > Math.min(y, MIDDLE) - c.half) return false;
  }
  const parked = c.task === 'stand' && y - c.half > ALONG ? pullouts.at(lane.way, x) : null;
  c.x = x;
  c.y = y;
  c.speed = Math.min(speed, wish(c, x));
  c.settle();
  c.shifting = false;
  c.passes = null;
  c.stopAt = c.slowAt = Infinity;
  c.signal = 'off';
  c.horn = false;
  if (bumped) c.bumped = looks;
  if (parked) {
    c.standsAt = x;
    c.standsBeside = y;
    if (bumped) c.stays = Math.max(c.stays, chance.between(seconds));
    pullouts.enter(parked, c);
    c.busy = OUT;
  } else drive(c, beside && speed < ROLLS);
  road.add(c);
  c.rig.settle();
  return true;
}

/** `waits`: he stands beside the lane. */
function drive(c: Driver, waits: boolean): void {
  c.starts = waits;
  c.occupied = true;
  if (waits) c.begin('wait');
  else if (Math.abs(c.y - MIDDLE) > NEAR) {
    c.begin('join');
    c.shift(MIDDLE, Math.max(RETURNS.least, RETURNS.seconds * c.speed));
  } else c.begin('drive');
}
