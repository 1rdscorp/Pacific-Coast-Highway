/**
 * Tells when somebody takes hold of something again that was let go, compared with where it lay, however it lay. On its way back to the middle, or up
 * again, it only comes to rest.
 *
 * A steering wheel comes back by its spring, swings past the middle, and may do so several times. What tells that from hands is the spring: all the time
 * that the wheel is on the other side it is driven back to the middle. Hands turn it further, or hold it there.
 */
import { damp } from '../core/math';
import type { Places, Using } from './InHand';

/**
 * Something swings as long as it is driven back by at least `pull`, in steps per second squared (a step is what counts as a movement). After `held`
 * seconds without that it is in somebody's hands. Once it has been near the middle for `rests` seconds it lies still, and nothing swings any more.
 */
const SWING = { pull: 14, held: 0.1, rests: 0.5 };
/** Speed and pull are averaged with this half-life, seconds, because sensors tremble. */
const SMOOTH = 0.02;

/** One thing that was let go: a steering wheel, a stick, a pedal. */
class Resting {
  /** The side to which it was turned before, -1 or 1, or 0 since it lies still. And the one to which it is turned now, or 0 as long as it is near the middle. */
  private before: number;
  private out = 0;
  /** For how long it has been near the middle, and in hands on the other side, seconds. */
  private near = 0;
  private held = 0;
  /** Where it was in the last frame, how fast it moves, and how that changes. */
  private last: number;
  private speed = 0;
  private push = 0;

  /** `lay`: where it lies, or the nearest to the middle that it has been since. */
  constructor(private lay: number, private readonly step: number) {
    this.before = Math.abs(lay) > step ? Math.sign(lay) : 0;
    this.last = lay;
  }

  /** Once per frame, with where it is. True when somebody has moved it. */
  moved(dt: number, at: number): boolean {
    const { step, out } = this;
    this.feel(Math.max(dt, 1e-3), at);
    if (at * this.lay <= 0) this.lay = 0;
    else if (Math.abs(at) < Math.abs(this.lay)) this.lay = at;
    const off = Math.abs(at - this.lay);
    this.out = off > step || (out && off > step / 2) ? Math.sign(at) : 0; // it has to come well back, or one that trembles would come and go all the time
    if (out && this.out !== out) [this.before, this.held] = [out, 0];
    if (!this.out) {
      this.near = Math.abs(at) <= step ? this.near + dt : 0;
      if (this.near > SWING.rests) this.before = 0;
      return false;
    }
    this.near = 0;
    if (this.lay !== 0 || this.out !== -this.before) return off > step; // no spring brings it there
    if (-this.push * this.out < SWING.pull * step) this.held += dt;
    return off > step && this.held > SWING.held;
  }

  private feel(dt: number, at: number): void {
    const { speed } = this;
    const ease = damp(SMOOTH, dt);
    this.speed += ((at - this.last) / dt - speed) * ease;
    this.push += ((this.speed - speed) / dt - this.push) * ease;
    this.last = at;
  }
}

export class LetGo {
  private readonly all = new Map<Using, Resting[]>();

  /** Everything is let go now. */
  mark(places: Places): void {
    this.all.clear();
    this.follow(places);
  }

  /** Something of this kind has just been plugged in: it is let go where it is. */
  begin(kind: Using): void {
    this.all.delete(kind);
  }

  /** Once per frame: whether anything has moved further than its `step` since then, and not only by itself. */
  moved(dt: number, places: Places): boolean {
    this.follow(places);
    let yes = false;
    for (const [kind, { at }] of places) at.forEach((v, i) => { if (this.all.get(kind)![i]!.moved(dt, v)) yes = true; });
    return yes;
  }

  /** What is pulled out is forgotten. */
  private follow(places: Places): void {
    for (const kind of this.all.keys()) if (!places.has(kind)) this.all.delete(kind);
    for (const [kind, { at, step }] of places) if (!this.all.has(kind)) this.all.set(kind, at.map((v) => new Resting(v, step)));
  }
}
