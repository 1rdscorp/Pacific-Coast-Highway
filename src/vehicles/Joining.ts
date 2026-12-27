/**
 * How auto-drive gets into its lane from beside it: out of a pullout, from the shoulder, from the wrong side of the road. It switches the turn signal on and waits with the foot on the brake until its lane, and the
 * other one if it has to cross that, are free for as long as it needs. Then it goes, and does not look back any more once it is in the way of others. Without others on the road there is nothing to wait for.
 */
import type { RoadPath } from '../map/RoadPath';
import type { GuardrailSpan } from '../map/types';
import type { Plan, Room } from '../traffic/types';
import { Rehearsal } from './Rehearsal';
import type { Handling, Signal } from './Vehicle';

/** Whoever knows whether there is room for a plan (src/traffic/room.ts). */
export interface Lookout { room(plan: Plan, way: 1 | -1, crosses: boolean, bold: number): Room }

/** It is outside its lane when it is so far from the middle of that, metres, or its nose points so far to the side, radians, or the end of its trailer is so far from where it belongs, metres. */
const OUTSIDE = { off: 1, turned: 0.35, trailer: 1.8 };
/** And it is back in its lane when all of that is less than this. */
const INSIDE = { off: 0.7, turned: 0.15, trailer: 1.2 };
/** Slower than this it stands, m/s. If a blow has pushed it so far out of its lane by then, it looks and waits again before it goes on. The trailer may be anywhere: it has come round a bend. */
const STANDS = 0.5;
const PUSHED = { off: 1.5, turned: 0.5, trailer: Infinity };
/** On the wrong side of the road and faster than this it is better off anywhere else, m/s. */
const ROLLS = 2;
/** It looks so often, seconds, and shows the turn signal for so long before it sets off. */
const LOOKS = 0.2;
const SIGNALS = 1;
/** Having set off it is not put off by everything: it accepts so much more braking. */
const BOLD = 1.6;
/** The edge of the lanes, metres from the centreline: beyond it one is in nobody's way. */
const EDGE = 3.6;

export class Joining {
  /** Nothing to do; or it waits beside the lane, or steers into it. */
  state: 'inLane' | 'waits' | 'goes' = 'inLane';
  /** The angle at which it swings out, radians. */
  angle = 0;
  signal: Signal = 'off';
  /** What it has found out last: `blocked` when something stands in the way for good. */
  room: Room = 'nobody';
  /** Metres to the right of the centreline when it began to wait: if it still rolls, it stays there. */
  beside = 0;
  /** Seconds since then, and until it looks again. */
  waited = 0;
  private due = 0;
  private fresh = true;
  private readonly rehearsal: Rehearsal;

  constructor(road: RoadPath, private readonly handling: Handling, rails: readonly GuardrailSpan[]) {
    this.rehearsal = new Rehearsal(road, handling, rails);
  }

  begin(): void {
    this.fresh = true;
    this.state = 'inLane';
    this.signal = 'off';
  }

  pass(dt: number): void {
    this.due -= dt;
    this.waited += dt;
  }

  /** Once per frame: its place on the road, metres to the right of where it wants to be, how far it is turned to the right of its way, radians, how the road bends that way, and its speed. */
  update(s: number, d: number, off: number, turned: number, bend: number, speed: number, way: 1 | -1, others: Lookout): void {
    if (this.state === 'inLane') {
      if (this.fresh ? this.within(off, turned, bend, OUTSIDE) : Math.abs(speed) > STANDS || this.within(off, turned, bend, PUSHED)) {
        this.fresh = false;
        return;
      }
      this.state = 'waits';
      this.due = this.waited = 0;
      this.beside = d * way;
      this.fresh = false;
      this.signal = (Math.abs(off) > OUTSIDE.off ? off : turned) > 0 ? 'left' : 'right';
    } else if (this.within(off, turned, bend, INSIDE)) {
      this.begin();
      this.fresh = false;
      return;
    }
    if (this.due > 0) return;
    const { rehearsal, handling: { manner: { joins, returnAngle } } } = this;
    const goes = this.state === 'goes';
    if (goes && this.inTheWay(off, turned)) return;
    this.due = LOOKS;
    // sharply only when there is no room for a calmer way; and the calmest is too slow when it has to get across the other lane. A way off the ground beside the road is no way as long as there is another one,
    // and one into a guardrail or down the slope never is
    let room: Room = 'blocked';
    let stays = false;
    for (let k = off > 0 ? -1 : 0; k < 2 * joins.angles.length; k++) {
      if (k === joins.angles.length && stays) break;
      const angle = joins.angles[k % joins.angles.length] ?? returnAngle;
      rehearsal.run(s, d, turned, speed, way, angle);
      if (rehearsal.fails || (rehearsal.leaves && k < joins.angles.length)) continue;
      stays = true;
      this.angle = angle;
      const wrong = way > 0 ? rehearsal.left[0]! < 0 : rehearsal.right[0]! > 0;
      const found = others.room(rehearsal, way, !(wrong && speed > ROLLS), goes ? BOLD : 1);
      if (found !== 'blocked') room = found;
      if (found === 'free' || found === 'nobody') break;
    }
    this.room = room;
    const ready = goes || speed > STANDS || this.waited > SIGNALS;
    this.state = room === 'nobody' || (room === 'free' && ready) ? 'goes' : 'waits';
  }

  private within(off: number, turned: number, bend: number, { off: aside, turned: angle, trailer }: typeof OUTSIDE): boolean {
    if (Math.abs(off) > aside || Math.abs(turned) > angle) return false;
    const van = this.handling.towed();
    if (!van) return true;
    const end = off - van.pin * Math.sin(turned) - van.behind * Math.sin(turned + van.turned) - (bend * (van.pin + van.behind) ** 2) / 2;
    return Math.abs(end + (bend * van.base ** 2) / 2) < trailer; // in a bend it always cuts the corner a little
  }

  /** A part of it is in one of the lanes already. */
  private inTheWay(off: number, turned: number): boolean {
    const { nose, tail, half, manner: { laneCenter } } = this.handling;
    const [y, sin, side] = [laneCenter + off, Math.sin(turned), half * Math.cos(turned)];
    return y - side + Math.min(nose * sin, -tail * sin) < EDGE && y + side + Math.max(nose * sin, -tail * sin) > -EDGE;
  }
}
