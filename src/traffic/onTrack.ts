/** What stands in the way of somebody who turns off, or who comes out of a side road. On the highway Highway.ts looks for that. */
import { TRAFFIC } from '../config/traffic';
import type { Driver } from './Driver';
import type { Highway } from './Highway';
import type { Surroundings } from './Surroundings';
import { STEP, type Track } from './Track';

const { corner } = TRAFFIC.sideRoads;
/** They look at the next so many metres, at places so far apart. */
const LOOKS = 45;
const APART = 4 * STEP;
/** Space to either side that they want beside something, metres. */
const ASIDE = 0.4;
/** Somebody of the traffic who is slower than this stands, m/s. */
const STANDS = 1;
/** Further than this from the highway nobody knows more of the player's vehicle than its middle, metres. It takes so much room around that. */
const FAR = 30;
const PLAYER = 3;

/** Where on this track the front bumper of the driver would touch something that stands there, counted like his `x`. Infinite if the way is free. */
export function blockedAt(road: Highway, c: Driver, track: Track, { player }: Surroundings): number {
  const { lane, half } = c;
  const reach = half + ASIDE;
  const from = Math.max(track.leaves ? track.at : track.far, c.x);
  const until = Math.min(track.leaves ? track.far : track.at, from + LOOKS);
  const far = Math.abs(player.d) > FAR ? lane.road.offset(player.s, player.d, middle) : null;
  for (let x = from; x <= until; x += APART) {
    const side = track.side(x);
    const along = x - track.lag(x);
    for (const thing of road.things) {
      const it = lane.way > 0 ? thing.south : thing.north;
      if (along > it.rear - reach && along < it.front + reach && side > it.left - reach && side < it.right + reach) return x;
    }
    if (far) {
      track.point(x, place);
      if (Math.hypot(place.x - far.x, place.z - far.z) < PLAYER + reach) return x;
    }
    if (stands(road, c, along, side, reach)) return x;
  }
  return Infinity;
}

/** Whoever is slower than the first number, m/s, with his foot on the brake, or brakes harder than the second, m/s^2, may stop where he is. */
const HELD = { below: 1, brakes: 1 };

/** Seconds until this driver, who crosses the other lane to turn off or on his way out of a side road, has nothing any more between these two lines of it, metres to the right of the centreline. Infinite if he may stop. */
export function crossed({ track, x, long, half, speed, want, stopAt, me }: Driver, left: number, right: number): number {
  if (!track || want < (speed < HELD.below ? 0 : -HELD.brakes)) return Infinity;
  const until = track.leaves ? track.far : track.at;
  let last = x - long;
  for (let at = last; at < Math.min(until, x + LOOKS); at += STEP) {
    const side = track.side(at);
    if (side - half < right && side + half > left) last = at;
  }
  const metres = last + long - x; // his end takes the same way
  if (stopAt < x + metres) return Infinity;
  const top = Math.max(speed, corner);
  const gains = (top * top - speed * speed) / (2 * me.accel);
  return metres < gains ? (Math.sqrt(speed * speed + 2 * me.accel * metres) - speed) / me.accel : (top - speed) / me.accel + (metres - gains) / top;
}

/** Somebody of the traffic stands at this place of the driver's lane or beside it: in a pullout at the junction, in a queue across it, or in the side road. */
function stands(road: Highway, c: Driver, along: number, side: number, reach: number): boolean {
  for (const other of road.on(c.way)) {
    if (other === c || other.speed > STANDS || other.x <= c.x) continue;
    const front = other.x - other.lag;
    if (along > front - other.long - reach && along < front + reach && side > other.left - reach && side < other.right + reach) return true;
  }
  const place = c.lane.length - along;
  for (const other of road.on(-c.way as 1 | -1)) {
    if (other.speed > STANDS) continue;
    const front = other.x - other.lag;
    if (place > front - other.long - reach && place < front + reach && -side > other.left - reach && -side < other.right + reach) return true;
  }
  return false;
}

const middle = { x: 0, y: 0, z: 0 };
const place = { x: 0, z: 0 };
