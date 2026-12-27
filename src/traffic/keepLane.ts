/** Where in the lane somebody drives: everybody has a favourite place, sways a little, and takes bends in his own way. Whoever meets something wide moves over. */
import { TRAFFIC } from '../config/traffic';
import { clamp } from '../core/math';
import type { Driver } from './Driver';
import { meeting } from './gaps';
import type { Highway } from './Highway';
import { MIDDLE } from './Lane';

const { sway } = TRAFFIC;
/** They look so many seconds ahead. The end of a trailer only follows where its tractor has been a moment before: whoever pulls one swings out for the next bend as early as the second number. */
const AHEAD = 0.6;
const EARLY = 2;
/** The lane is so wide from its middle to the lines, metres, and nobody likes to come closer to them than the second number. */
const HALF = 1.75;
const CLEAR = 0.15;
/** How far a driver cuts a bend: metres for every 1 / metre. Vehicles whose tails come in further than `LONG` do the opposite, by the share `OUT` of that, and use the shoulder up to there, metres. */
const CUTS = 25;
const LONG = 10;
const OUT = 0.6;
const SHOULDER = 4.6;
/** How far a motorcycle swings out and in for a bend: metres for every 1 / metre, and at most. Its rider sways less than somebody in a car, by this share. */
const RIDES = { swing: 70, most: 0.55, sways: 0.7 };
/**
 * Somebody comes towards us: from so many seconds before we meet one keeps so far from him, metres, and drives a little further right than usual in any case. Whoever is over the line, like a long truck in a tight
 * bend, is seen `sooner`. But nobody goes further to the right than `most` for that. Whoever drives something long looks further ahead, because its tail takes seconds to follow, and keeps further away: where two
 * trucks meet in a tight bend they need all of the road and some gravel.
 */
const MEET = { seconds: 2.5, sooner: 5.5, clear: 0.55, right: 0.12, most: 1.3 };
const MEET_LONG = { seconds: 8, clear: 0.95, most: 1.8 };

/** Metres to the right of the centreline. */
export function keepLane(c: Driver, road: Highway): number {
  const { lane, me, kind, sweep, speed } = c;
  const x = c.x + AHEAD * speed;
  const later = c.trailer ? lane.bend(c.x + EARLY * speed) : 0;
  const bend = Math.abs(later) > Math.abs(lane.bend(x)) ? later : lane.bend(x);
  const half = kind.width / 2;
  const room = Math.max(0, HALF - half - CLEAR);
  const sways = sway.side * c.sideWave;
  let place: number;
  // out before the bend, in at its middle, out again
  if (kind.drives === 'motorcycle') place = MIDDLE + clamp(c.flank + RIDES.swing * lane.peak(x), -RIDES.most, RIDES.most) + RIDES.sways * sways;
  else if (sweep < LONG) place = MIDDLE + clamp(me.habit + sways + Math.sign(bend) * Math.min(me.cuts, CUTS * Math.abs(bend)), -room, room);
  else place = clamp(MIDDLE + clamp(me.habit + sways, -room, room) - OUT * bend * sweep, half + CLEAR, Math.max(MIDDLE, Math.min(lane.edge(x), SHOULDER) - half - CLEAR));
  const long = sweep >= LONG;
  const over = meeting(road, c, long ? MEET_LONG.seconds : MEET.sooner);
  const other = over < 0 || long ? over : meeting(road, c, MEET.seconds);
  if (other === Infinity) return place;
  const { clear, most } = long ? MEET_LONG : MEET;
  const least = clear - other + half - Math.min(0, bend * sweep);
  const edge = Math.min(lane.edge(c.x), lane.edge(x), lane.edge(x + speed));
  return Math.max(place + MEET.right, Math.min(least, MIDDLE + most, edge - half - CLEAR));
}
