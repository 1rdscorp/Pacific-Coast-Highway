/**
 * Whether there is room for the player's vehicle, which auto-drive wants to steer into its lane from beside it. The plan says where it will be at every step (vehicles/Rehearsal.ts), and here everybody else drives
 * on in the same steps. Whoever is past before it comes has nothing to do with it, and those who come after it must not have to brake for it in earnest.
 */
import { Blocker } from './Blocker';
import type { Driver } from './Driver';
import { WAYS, type Highway } from './Highway';
import { MIDDLE, type Lane } from './Lane';
import { wish } from './think';
import type { Plan, Room } from './types';

/** Space at the side, metres: to somebody who drives, and to whatever stands there. */
const ASIDE = 0.35;
const TIGHT = 0.3;
/** Space to somebody who goes past before it comes, metres; and whoever slows down at this moment goes on with that for so many seconds. Space to whatever stands there, metres. */
const PAST = 6;
const SLOWS_ON = 3;
/**
 * Drivers brake for something that moves towards their lane as if it were already where it will be in so many seconds (Blocker.ts), also when it only swings out towards the centreline. Whoever is further than this
 * past its rear end by then, metres, does not mind any more.
 */
const SEES = 0.8;
const BESIDE = 2;
const CLOSE = 0.7;
/** Those who come after it slow down for it, but no harder than this, m/s^2, to stay so many metres away, and only when they have seen it for so many seconds. */
const BRAKES = 1.5;
const SLOWS = 0.3;
const KEEPS = 3;
const REACTS = 0.75;
/** Nor shall it have to brake harder than this itself for the one in front once it is in its lane, m/s^2. */
const CATCHES = 1.2;
/** Slower than this somebody stands, m/s. Behind another one who stands he stays there for the moment, if that one is so close, metres. */
const STANDS = 0.3;
const QUEUES = 12;
/** Whoever is slower than he likes speeds up by so much, m/s^2, as long as the player's vehicle has not set off yet. */
const SPEEDS_UP = 1.2;
/**
 * Who does not matter: those who drive the same way so many metres ahead; those from the front who are further past it than this, which is more than the length of a truck; and whoever is so far away that he would
 * not get there at this speed, m/s.
 */
const AHEAD = 250;
const LENGTH = 30;
const FASTEST = 32;
/** Somebody who will stand beside the road for longer than this blocks the way there, seconds. */
const LONG = 20;

/** `crosses` false: it is on the wrong side of the road already, and to stay there would be worse; so those who come from there do not count. `bold`: 1, and more for somebody who has already set off. */
export function room(road: Highway, plan: Plan, way: 1 | -1, crosses: boolean, bold: number): Room {
  let answer: Room = 'nobody';
  for (const mine of WAYS) {
    const list = road.on(mine);
    const lane = road.lane(mine);
    if (list.length && answer === 'nobody') answer = 'free';
    if (mine !== way && !crosses) continue;
    const sameWay = mine === way;
    const here = mine > 0 ? plan.from[0]! : lane.length - plan.to[0]!;
    const seconds = (sameWay ? plan.steps : plan.settled + 1) * plan.step;
    for (const c of list) {
      if (c.rear > here + (sameWay ? AHEAD : LENGTH)) continue;
      if (here - c.x > FASTEST * seconds) break;
      if (meets(plan, c, lane, sameWay, bold)) {
        if (c.task === 'stand' && c.stays > LONG) return 'blocked';
        answer = 'wait';
      }
      if (c.lets && c.x < here) break; // all the others are behind him
    }
  }
  for (const { south: it, own } of road.things) {
    if (own) continue;
    if (answer === 'nobody') answer = 'free';
    for (let k = 0; k <= plan.settled && k < plan.steps; k++) {
      if (!takes(plan, k, road.south, it.left, it.right, TIGHT, 0) || taken.from > it.front + CLOSE || taken.to < it.rear - CLOSE) continue;
      if (it.stood > 1) return 'blocked';
      answer = 'wait';
      break;
    }
  }
  return answer;
}

/** Somebody and the plan would get in each other's way. */
function meets(plan: Plan, c: Driver, lane: Lane, sameWay: boolean, bold: number): boolean {
  const right = c.task === 'round' ? Math.max(c.right, MIDDLE + c.half) : c.right; // he comes back into his lane
  const parked = c.task === 'stand' || c.task === 'wait';
  const { leader } = c;
  const stays = parked || (c.speed < STANDS && !!leader && Math.abs(leader.speed) < STANDS && (c.gap < QUEUES || leader instanceof Blocker));
  const aside = c.speed < STANDS ? TIGHT : ASIDE;
  const until = c.lets ? Math.max(c.x, c.stopAt) : Infinity;
  const likes = Math.max(c.speed, wish(c, c.x));
  const up = bold > 1 ? 0 : SPEEDS_UP;
  const { step } = plan;
  /** He is past before it comes, though he does not speed up; or he stays behind it, though he goes as fast as he likes. */
  let [before, after] = [true, true];
  let [slow, fast, speed, seen, least] = [c.x, c.x, c.speed, 0, CLOSE];
  const steps = sameWay ? plan.steps : Math.min(plan.steps, plan.settled + 1);
  for (let k = 0; k < steps; k++) {
    let brakes = 0;
    if (takes(plan, k, lane, c.left, right, aside, sameWay ? 0 : SEES)) {
      const its = plan.speed[k]! * lane.way;
      if (before && k <= plan.settled) {
        const ahead = slow - c.x + c.rear - taken.to;
        before = ahead > PAST && slow - SEES * c.speed > taken.from + BESIDE;
        if (before && sameWay && k === plan.settled && its > c.speed) before = (its - c.speed) ** 2 < 2 * CATCHES * bold * (ahead - KEEPS);
      }
      if (after) {
        const gap = taken.from - fast;
        const closing = speed - its;
        if (k === 0) least = Math.min(least, gap);
        if (closing > 0 && speed > STANDS && !stays) brakes = (closing * closing) / (2 * Math.max(gap - KEEPS, 0.1));
        after = gap >= least && brakes < BRAKES * bold;
      }
      if (!before && !after) return true;
      seen += step;
    }
    slow += Math.max(0, c.speed + Math.min(0, c.accel) * Math.min(k * step, SLOWS_ON)) * step;
    if (stays) continue;
    if (c.lets) speed = Math.max(0, speed - (speed * speed * step) / (2 * Math.max(until - fast, 0.5)));
    else speed = brakes > SLOWS && seen > REACTS ? Math.max(0, speed - brakes * step) : Math.min(likes, speed + up * step);
    fast += speed * step;
  }
  return false;
}

/**
 * From where to where along a lane the plan takes up the road at one step, metres, as far as it is in the way of somebody who drives between these two places across it; or will be in so many seconds if it goes on
 * sideways as it does then. False if it is not.
 */
const taken = { from: 0, to: 0 };
function takes({ parts, from, to, left: lefts, right: rights, across }: Plan, k: number, { way, length }: Lane, left: number, right: number, aside: number, seconds: number): boolean {
  taken.from = Infinity;
  taken.to = -Infinity;
  const south = way > 0;
  const goes = across[k]! * seconds;
  for (let i = parts * k; i < parts * (k + 1); i++) {
    const [l, r] = [lefts[i]! + Math.min(0, goes), rights[i]! + Math.max(0, goes)];
    if ((south ? l : -r) > right + aside || (south ? r : -l) < left - aside) continue;
    taken.from = Math.min(taken.from, south ? from[i]! : length - to[i]!);
    taken.to = Math.max(taken.to, south ? to[i]! : length - from[i]!);
  }
  return taken.to > taken.from;
}
