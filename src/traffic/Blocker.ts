/**
 * Something that is on the road without belonging to the traffic, as the drivers of one lane see it: the player's vehicle, its trailer, or a wreck. The game says once per frame where such things are; this
 * remembers which is which, and how they have moved.
 */
import { TRAFFIC } from '../config/traffic';
import type { Obstacle } from '../physics/obstacle';
import type { Lane } from './Lane';
import { Memory, type Leader } from './Memory';

/** What moves sideways will be so many seconds further that way when somebody gets there. */
const COMES = 0.8;
/** A change of speed is measured over about so many seconds. */
const SMOOTH = 0.15;

export class Blocker implements Leader {
  readonly memory = new Memory();
  /** Its near and its far end along the lane, and its sides to the right of the centreline, metres. */
  rear = 0;
  front = 0;
  left = 0;
  right = 0;
  /** Along the lane, m/s: below 0 it comes towards those who drive there. */
  speed = 0;
  accel = 0;
  /** Seconds since it has come to a stop. */
  stood = 0;
  /** Seconds since somebody has driven around it. The next ones follow soon. */
  passed = Infinity;
  /** Seconds until the next entry in its memory. */
  private due = 0;

  constructor(readonly lane: Lane) {}

  /** `fresh`: it was not there before. */
  update(dt: number, { from, to, left, right, along, across }: Obstacle, fresh: boolean): void {
    const { lane } = this;
    const ahead = lane.way > 0;
    const speed = along * lane.way;
    if (fresh) this.accel = 0;
    else if (dt > 0) this.accel += ((speed - this.speed) / dt - this.accel) * Math.min(1, dt / SMOOTH);
    this.speed = speed;
    this.rear = lane.s(ahead ? from : to);
    this.front = lane.s(ahead ? to : from);
    const [l, r] = ahead ? [left, right] : [-right, -left];
    const comes = across * lane.way * COMES;
    this.left = l + Math.min(0, comes);
    this.right = r + Math.max(0, comes);
    this.stood = Math.abs(speed) < 0.3 ? this.stood + dt : 0;
    this.passed += dt;
    if (fresh) {
      this.memory.settle(this);
      this.stood = 0;
      this.passed = Infinity;
    }
    if ((this.due -= dt) > 0) return;
    this.due += TRAFFIC.think;
    this.memory.add(this);
  }
}
