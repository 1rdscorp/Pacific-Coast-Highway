/** What a driver finds out about the others before he does something: whether there is a gap, whether nobody comes, and who waits behind him. All distances are metres. */
import type { Driver } from './Driver';
import type { Highway } from './Highway';

/** In a queue nobody is further behind the one in front than this, metres. */
const QUEUES = 12;
/** And the player is further behind him at times. */
const PLAYER_QUEUES = 20;
/** So close before the ends of the map everybody stops, because the highway is closed there, and nobody wins anything by driving past somebody else, metres. */
export const DEAD_END = 100;
/** Whoever pulls out needs this much of the lane ahead of him, metres, and trusts the player to be so many seconds sooner there than it looks. */
const PULLS = 8;
const CARE = 1;
/** What keeps further than this from the centreline is beside the road, metres. */
export const ALONG = 3.6;
/** Those who drive around something in the other lane need so many metres of this one: before it, as they see it, and after it to get back: that much, or for a car with some effort only the last number. */
const CLEAR = { swings: 22, returns: 40, least: 18 };
/** Nobody brakes harder than this for courtesy, m/s^2. */
const COURTESY = 3;
/** Whoever has waited for less than the first number of seconds lets somebody of the other direction go who has waited for more than the second. */
const LETS = { less: 25, more: 60 };
/** Those who stand further ahead than this are of no concern, metres. */
const QUEUE_LOOKS = 250;
/** Space that somebody needs beside one who is parked, metres. */
const BESIDE = 0.4;
/** What begins further than this to the right of the centreline, metres, leaves room enough beside it in the lane. */
const INSIDE = 2.5;
/** Somebody who comes towards us has gone past when his tail is so far behind our front bumper, metres. */
const PAST = 1;
/** Somebody who has stood for no longer than this in the other lane, seconds, has only let somebody by and goes on at any moment. */
const GOES_ON = 4;
/** Somebody of the other direction is really in this lane when he is further over the centreline than this, metres. */
const HALF_LANE = 1;
/** Slower than the first of these somebody stands, and slower than the second one he crawls along at best, m/s. */
const STANDS = 0.3;
const CRAWLS = 2;
/** Nobody pulls out right before somebody who is closer than the first number behind him, metres, unless that one is slower than the second, m/s: then the last one is enough. */
const CLOSE = 3;
const CREEPS = 0.5;
const BUMPERS = 0.3;
/** Somebody of the other direction who is in this lane matters from so far away. */
const FAR = 130;

/** It takes up some of the highway. Whoever has turned off stays in the list of his lane, however far down the side road he is, and whoever stands in a pullout does so too. */
export const onHighway = ({ left, right }: { readonly left: number; readonly right: number }): boolean => left < ALONG && right > -ALONG;

/**
 * How close to the centreline the next one comes whom this driver will meet within so many seconds, metres: below 0 he is over it with his tail, or drives there. Infinite if nobody comes.
 */
export function meeting(road: Highway, { x, speed, way, lane }: Driver, seconds: number): number {
  let reach = Infinity;
  const place = lane.length - x;
  for (const other of road.on(-way as 1 | -1)) {
    const gap = place - other.x; // the first ones in the list have long gone past
    if (gap + other.long < 0) continue;
    if (gap > seconds * (speed + other.speed) + 1) break;
    if (onHighway(other)) reach = Math.min(reach, other.reach);
  }
  for (const thing of road.things) {
    const it = way > 0 ? thing.north : thing.south;
    if (it.left + it.right < 0 && it.speed < 1) continue; // it is in our lane, and does not come towards us
    if (place - it.rear > 0 && place - it.front < seconds * (speed + Math.max(0, it.speed)) + 1) reach = Math.min(reach, it.left);
  }
  return reach;
}

/** The player comes towards this driver, and is between these two distances away, metres. */
export function approaches(road: Highway, { x, way }: Driver, near: number, far: number): boolean {
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    if (it.speed < -1 && it.rear - x > near && it.rear - x < far) return true;
  }
  return false;
}

/** Whether high beams would blind nobody: no one comes within the first distance, and no one drives ahead within the second, metres. */
export function nobodyNear(road: Highway, { x, way, lane }: Driver, oncoming: number, ahead: number): boolean {
  const place = lane.length - x;
  for (const other of road.on(-way as 1 | -1)) {
    if (place - other.x > oncoming) break;
    if (place > other.x && other.occupied) return false;
  }
  for (const other of road.on(way)) {
    if (other.x <= x) break;
    if (other.rear - x < ahead && other.occupied) return false;
  }
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    if (it.rear > x && it.rear - x < oncoming) return false;
  }
  return true;
}

/** How many stand behind this driver, one after the other. */
export function waiting(road: Highway, c: Driver, index: number): number {
  const list = road.on(c.way);
  let count = 0;
  let end = c.rear;
  for (let k = index + 1; k < list.length; k++) {
    const other = list[k]!;
    if (other.task === 'stand' || other.task === 'wait') continue;
    if (other.x < end - QUEUES || other.speed > 1) break;
    end = other.rear;
    count++;
  }
  return count;
}

/** Metres that this driver can roll back: to the next one behind him, whoever or whatever that is. */
export function roomBehind(road: Highway, c: Driver, index: number): number {
  const list = road.on(c.way);
  let gap = Infinity;
  for (let k = index + 1; k < list.length; k++) {
    const other = list[k]!;
    if (!behind(c, other)) continue;
    gap = c.rear - other.x;
    break;
  }
  for (const thing of road.things) {
    const it = c.way > 0 ? thing.south : thing.north;
    if (behind(c, it) && it.front < c.x) gap = Math.min(gap, c.rear - it.front);
  }
  return gap;
}

/** It is not beside this driver, but would be in his way if he rolled back. */
const behind = (c: Driver, it: { readonly left: number; readonly right: number }): boolean => it.left < c.right && it.right > c.left;

/** Somebody of the traffic stands or crawls in this driver's lane, within so many metres after a place. */
export function standsBeyond(road: Highway, c: Driver, place: number, close: number): boolean {
  for (const other of road.on(c.way)) {
    if (other.x < place) break;
    if (other !== c && other.rear < place + close && other.speed < CRAWLS && other.left < c.right && onHighway(other)) return true;
  }
  return false;
}

/** Somebody of the traffic stands beside this driver, or further on as far as `place`, where he would come by if he went to `y`. */
export function standsOnWay(road: Highway, c: Driver, y: number, place: number): boolean {
  const reach = c.half + BESIDE;
  for (const other of road.on(c.way)) {
    if (other.x < c.rear) break;
    if (other !== c && other.speed < STANDS && other.rear < place && other.left < y + reach && other.right > y - reach) return true;
  }
  return false;
}

/** Something stands in the lane of those who come towards this driver as well, and one of them has waited for so long, within so many metres, that it is his turn. */
export function lets(road: Highway, { x, way, lane, stuck }: Driver, metres: number): boolean {
  if (stuck > LETS.less) return false;
  for (const other of road.on(-way as 1 | -1)) {
    const gap = lane.length - x - other.x;
    if (gap > metres) break;
    if (gap > 0 && other.thing && other.stuck > LETS.more && onHighway(other)) return true;
  }
  return false;
}

/** Something or somebody stands or crawls in this driver's lane between these two places. */
export function standsIn(road: Highway, c: Driver, from: number, to: number): boolean {
  for (const other of road.on(c.way)) if (other !== c && other.speed < CRAWLS && other.x > from && other.rear < to && other.left < ALONG && other.right > 0) return true;
  for (const thing of road.things) {
    const it = c.way > 0 ? thing.south : thing.north;
    if (Math.abs(it.speed) < CRAWLS && it.front > from && it.rear < to && it.left < ALONG && it.right > 0) return true;
  }
  return false;
}

/** What stands before this driver is the player, and he waits behind somebody or something himself, or before the closed end of the highway. */
export function queues(road: Highway, c: Driver, leader: { readonly front: number }): boolean {
  let { front } = leader;
  let player = false;
  for (const { own, south, north } of road.things) {
    if (!own) continue;
    const it = c.way > 0 ? south : north;
    player ||= it === leader;
    front = Math.max(front, it.front); // his tractor is ahead of his trailer
  }
  return player && (front > c.lane.length - DEAD_END || standsIn(road, c, front, front + PLAYER_QUEUES));
}

/** Seconds until the next one who drives in this driver's lane is where he stands beside it. 0 while somebody is there. */
export function gapBehind(road: Highway, c: Driver): number {
  const { way, x, rear, speed } = c;
  let least = Infinity;
  for (const other of road.on(way)) {
    if (other === c || !onHighway(other) || other.rear > x + PULLS + speed) continue;
    least = Math.min(least, until(rear - other.x, other.speed, speed));
    if (other.x < rear) break; // those behind him are further away
  }
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    if (it.left > ALONG || it.right < 0 || it.rear > x + PULLS + speed || it.speed < -0.5) continue;
    least = Math.min(least, until(rear - it.front, it.speed, speed) - CARE);
  }
  for (const other of road.strays) if (other.way !== way && -other.left > HALF_LANE && Math.abs(c.lane.length - other.x - x) < FAR && -other.right < ALONG) return 0;
  return least;
}

/** Somebody drives past the tail of this driver in his lane, or will be there within so many seconds. */
export function comesUp(road: Highway, c: Driver, seconds: number): boolean {
  const { way, rear, lag } = c;
  const nose = c.x - lag;
  for (const other of road.on(way)) if (other !== c && onHighway(other) && other.speed > STANDS && other.rear < nose && rear - other.x < seconds * other.speed) return true;
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    if (it.speed > STANDS && it.left < ALONG && it.right > 0 && it.rear < nose && rear - it.front < seconds * it.speed) return true;
  }
  return false;
}

/** The player drives close behind this driver, so many seconds or less. */
export function playerFollows(road: Highway, { way, rear, speed }: Driver, seconds: number): boolean {
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    const gap = rear - it.front;
    if (gap > 0 && gap < Math.max(QUEUES, seconds * speed) && it.speed > 2 && it.left < ALONG && it.right > 0) return true;
  }
  return false;
}

/** What somebody who drives around something needs of the other lane, metres. */
export interface Passing {
  /** Things that end before this place along his own lane do not count: he has found a way around them, though they may stick out into the other lane. */
  past: number;
  /** He swings out after so many metres. What stands there and ends before that he passes in his own lane. */
  begins: number;
  /** For what stands there so many metres are enough. */
  still: number;
  /** So far he comes over the centreline, with some space. What stands further away from it is not in his way. */
  over: number;
}

/** The other lane stays free for so many seconds and metres from here on, and for so many seconds more if it is the player who comes: `spare`. He may be speeding up. */
export function staysFree(road: Highway, { x, way, lane, sideRoad }: Driver, metres: number, seconds: number, passing: Passing | null = null, spare = 0): boolean {
  const { past, begins, still, over } = passing ?? { past: -Infinity, begins: 0, still: metres, over: ALONG };
  const place = lane.length - x;
  for (const other of road.on(-way as 1 | -1)) {
    if (!onHighway(other) || place + PAST < other.rear) continue;
    // or it waits for us to come out before it turns in
    if (other.speed < STANDS && (place - other.rear < begins || other.left > over || (sideRoad && other.sideRoad === sideRoad))) continue;
    const speed = passing || other.stood > GOES_ON ? other.speed : Math.max(other.speed, STANDS);
    if (!clear(place - other.x, speed, metres, seconds, still)) return false;
  }
  for (const thing of road.things) {
    if ((way > 0 ? thing.south : thing.north).front <= past) continue;
    const it = way > 0 ? thing.north : thing.south;
    if (it.left > ALONG || it.speed < -0.5 || place + PAST < it.rear || (it.speed < STANDS && (place - it.rear < begins || it.left > over))) continue;
    const speed = spare && it.speed >= STANDS ? it.speed + (Math.max(0, it.accel) * seconds) / 2 : it.speed;
    if (it.right > 0 && !clear(place - it.front, speed, metres, seconds + spare, still)) return false;
  }
  return true;
}

/** Somebody who comes from so far away with this speed leaves us so many seconds for so many metres. Who stands far enough away does not matter. */
const clear = (gap: number, speed: number, metres: number, seconds: number, still: number): boolean =>
  (speed < STANDS ? gap > still : gap > metres && (gap - metres) / Math.max(speed, 3) > seconds);

/** The player or a wreck stands beside the lane between these two places of it. */
export function occupied(road: Highway, { way }: Driver, from: number, to: number): boolean {
  for (const thing of road.things) {
    const it = way > 0 ? thing.south : thing.north;
    if (it.right > ALONG && it.front > from && it.rear < to) return true;
  }
  return false;
}

/** The next place where somebody can stop to let others by. */
const soonest = ({ x, speed }: Driver): number => x + (speed * speed) / (2 * COURTESY);
/** Whoever drives there can still stop before this place to let others by. */
export const canStop = (c: Driver, place: number): boolean => soonest(c) < place;

/**
 * Something stands in the other lane, and those who come from there need this one to get around it. Whoever would have to stop beside it, because the queue in his own lane reaches back so far, waits before
 * that stretch instead, or both directions would lock each other in. Whoever is already a little further on, because he has joined there or has not stopped to the inch, stops as soon as he can. Gives the
 * place where he has to stop, or infinity.
 */
export function keepsClear(road: Highway, c: Driver, index: number): number {
  const { way, long } = c;
  if (c.left < 0) return Infinity; // he has to get back into his lane before anything else
  const stops = queueEnds(road, c, index);
  if (stops === Infinity) return Infinity;
  let place = Infinity;
  const can = soonest(c);
  for (const thing of road.things) {
    const [mine, theirs] = way > 0 ? [thing.south, thing.north] : [thing.north, thing.south];
    if (theirs.stood < 1 || theirs.left > INSIDE || theirs.right < HALF_LANE) continue; // they can go by it in their own lane
    const from = Math.max(mine.rear - CLEAR.returns, can);
    if (stops > from && stops - long < mine.front + CLEAR.swings && from <= mine.rear - CLEAR.least) place = Math.min(place, from);
  }
  return place;
}

/** Where this driver will come to a stop: behind those who drive ahead of him, who will all stop behind the next one who stands, or before the next thing in the lane. Infinite if nothing stands there. */
function queueEnds(road: Highway, c: Driver, index: number): number {
  const list = road.on(c.way);
  let stands = c.thing ? c.thing.rear - c.swing : Infinity;
  let between = c.me.stands;
  for (let k = index - 1; k >= 0; k--) {
    const other = list[k]!;
    if (other.rear > stands || other.rear - c.x > QUEUE_LOOKS) break;
    if (other.left > ALONG || other.right < 0) continue;
    if (other.speed < CRAWLS) {
      stands = other.rear;
      break;
    }
    between += other.long + other.me.stands;
  }
  return stands - between;
}

/** Seconds until somebody has come up from behind who is so many metres away. Who has got up some speed already needs less. Whoever stands does not come, however close he is, as long as he is not beside us. */
function until(gap: number, theirs: number, speed: number): number {
  if (theirs < CREEPS && gap > BUMPERS) return Infinity;
  if (gap < CLOSE) return 0;
  return gap / theirs / (theirs > speed ? Math.min(1, 0.4 + (theirs - speed) / 16) : 0.3);
}
