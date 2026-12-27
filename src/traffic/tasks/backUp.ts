/**
 * Whoever has stopped too close behind something cannot swing out around it: he has to back up a little first. When somebody stands close behind him, that one has to do it before, and so on to the end of
 * the queue.
 */
import type { Driver } from '../Driver';
import { roomBehind } from '../gaps';
import type { Highway } from '../Highway';
import { MIDDLE } from '../Lane';
import { STRAIGHTENS } from '../Rig';

/** They roll back so fast, m/s, up to so close to the one behind, metres, and change that speed by so much, m/s^2. */
const ROLLS = -0.9;
const CLOSE = 1.3;
const GENTLE = 0.8;
/** After so many seconds without getting any further they give up. */
const GIVES_UP = 12;

/** Begins to back up by so many metres. */
export function begin(c: Driver, metres: number): void {
  c.gives = metres;
  c.backTo = c.x - metres;
  c.begin('back');
}

/** Somebody who waits: does the one in front want to come back? */
export function considerRoom(c: Driver, leader: Driver): boolean {
  if (leader.task !== 'back' || c.stood < 1 || c.gap > c.me.stands + leader.gives) return false;
  begin(c, leader.gives);
  return true;
}

/** Tells whether he has finished, or has given up. */
export function backUp(c: Driver, index: number, road: Highway): boolean {
  if (c.x > c.backTo && c.busy < GIVES_UP) {
    c.stood = 0;
    c.want = roomBehind(road, c, index) > CLOSE ? ROLLS : 0;
    if (c.speed < 0) c.busy = 0;
    return false;
  }
  c.want = 0;
  if (c.speed < 0) return false;
  c.gives = 0;
  c.begin('drive');
  return true;
}

/** One tick of that: `want` is the speed here. */
export function rollBack(c: Driver, dt: number): void {
  const speed = c.speed;
  c.speed = Math.min(0, speed + Math.max(-GENTLE * dt, Math.min(2 * GENTLE * dt, c.want - speed)));
  c.accel = 0;
  const metres = ((speed + c.speed) / 2) * dt;
  c.x += metres;
  const { track } = c;
  const axle = c.x - c.nose;
  let behind = c.y;
  if (track?.has(axle)) { // round the corner, the way that he has come
    c.lag = track.lag(axle);
    c.y = track.side(axle) + c.strays * track.rest(axle);
    c.claims = track.leaves ? MIDDLE : c.y; // back into the lane, or out of it
    behind = track.has(axle - c.trails) ? track.side(axle - c.trails) : MIDDLE;
  }
  c.tail += (behind - c.tail) * (1 - Math.exp(metres / STRAIGHTENS));
}
