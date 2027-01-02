/**
 * A steering wheel of flesh and steel, as far as numbers go: a rim with some weight on a motor like that of a 5.5 N m base, driven the way in which windows/wheel/wheel.c drives a real one, with its
 * steps, its soft beginning, its friction and damping, and everything as late as it comes in the game. For tests of what happens when the hands let go of it.
 */
import { clamp } from '../../src/core/math';
import type { WheelWire } from '../../src/input/WheelForce';

const [STEP, HOLDS, FADES, WAKES, SWING, SPINS, FLIES, CROSSES, CREEPS, SMOOTH, WALL] = [0.004, 0.12, 0.15, 0.8, 0.014, 1.6, 2.4, 1, 0.025, 0.012, 1.2]; // as in wheel.c
/** kg m^2, N m, and N m of its own friction. From the page to the motor, and from the wheel to the page, it takes so long, seconds. */
export const BASE = { weight: 0.03, most: 5.5, rubs: 0.12, late: 0.014, read: 0.008 };

export class PretendedRim implements WheelWire {
  /** Turns to the right, and turns per second. */
  at = 0;
  speed = 0;
  /** What the hands add, N m to the right. */
  hands = 0;
  /** Share of the motor's force, to the right. */
  force = 0;
  readonly told: string[] = [];
  private listener: (news: string) => void = () => {};
  private time = 0;
  private readonly post: { due: number; line: string }[] = [];
  private readonly past: { time: number; at: number }[] = [];
  private smooth = 0;
  /** How fast it was when it went through the middle, turns per second. */
  private crossed = 0;
  private awake = 0;
  private spare = 0;
  private way: 1 | -1 = 1;
  private wish = { since: -9, lasts: 0.016, from: 0, friction: 0, damper: 0, stiffness: 0, place: 0, stop: 0, hard: 0, gives: 1, list: [] as number[] };

  constructor(private readonly motor: 1 | -1 = 1, private readonly half = 1.25, private readonly base = BASE) {}

  hear(listener: (news: string) => void): void { this.listener = listener; }
  say(news: string): void { this.listener(news); }
  tell(line: string): void {
    this.told.push(line);
    this.post.push({ due: this.time + this.base.late, line });
  }
  /** Where the page sees it, -1 to 1. */
  get seen(): number {
    const then = this.past.findLast((p) => p.time <= this.time - this.base.read);
    return clamp((then?.at ?? this.at) / this.half, -1, 1);
  }

  run(seconds: number): void {
    for (this.spare += seconds; this.spare >= STEP; this.spare -= STEP) {
      this.time += STEP;
      while (this.post[0] && this.post[0].due <= this.time) this.obey(this.post.shift()!.line);
      this.smooth += (this.speed - this.smooth) * Math.min(1, STEP / SMOOTH);
      if (this.at * (this.past.at(-2)?.at ?? 0) <= 0) this.crossed = Math.abs(this.smooth);
      const want = this.decide();
      this.force += clamp(want - this.force, -STEP / SWING, STEP / SWING);
      for (let k = 0; k < 8; k++) {
        const h = STEP / 8;
        const torque = this.force * this.way * this.base.most * this.motor + this.hands - this.base.rubs * Math.tanh(this.speed / 0.01);
        this.speed += (torque / this.base.weight / (2 * Math.PI)) * h;
        this.at += this.speed * h;
        if (Math.abs(this.at) > this.half) [this.at, this.speed] = [Math.sign(this.at) * this.half, 0];
      }
      this.past.push({ time: this.time, at: this.at });
      if (this.past.length > 50) this.past.shift();
    }
  }

  private obey(line: string): void {
    const [word, ...rest] = line.split(' ');
    if (word === 'slack') this.wish.list = [];
    if (word !== 'force') return;
    const [way, ms, friction, damper, stiffness, place, stop, hard, gives, ...list] = rest.map(Number) as [number, number, number, number, number, number, number, number, number, ...number[]];
    this.wish = { from: this.wish.list.length ? this.wanted() : 0, since: this.time, lasts: ms / 1000, friction, damper, stiffness, place, stop, hard, gives, list };
    this.way = way as 1 | -1;
  }

  private wanted(): number {
    const { since, lasts, from, list } = this.wish;
    const share = ((this.time - since) / lasts) * list.length;
    const k = Math.floor(share);
    if (k < list.length) return (k ? list[k - 1]! : from) + (share - k) * (list[k]! - (k ? list[k - 1]! : from));
    const late = this.time - since - lasts - HOLDS;
    return late <= 0 ? list.at(-1)! : list.at(-1)! * clamp(1 - late / FADES, 0, 1);
  }

  private decide(): number {
    const { list, friction, damper, stiffness, place, stop, hard, gives, since, lasts } = this.wish;
    if (!list.length || this.time - since > lasts + HOLDS + FADES) {
      this.awake = 0;
      return 0;
    }
    this.awake = Math.min(1, this.awake + STEP / WAKES);
    const hold = clamp(friction * Math.tanh(this.smooth / CREEPS) + damper * this.smooth, -0.9, 0.9);
    let force = this.wanted() - clamp(stiffness * (this.at / this.half - place), -0.5, 0.5) - hold;
    const pace = Math.abs(this.smooth);
    if (force * this.smooth > 0 && pace > SPINS) force *= clamp(2 - pace / SPINS, 0, 1);
    const at = this.at / this.half;
    if (stop > 0 && Math.abs(at) > stop) {
      const [side, deep] = [Math.sign(at), clamp((Math.abs(at) - stop) / gives, 0, 1)];
      force = clamp(force * (1 - deep), -1, 1) - side * hard * deep;
      force -= clamp(WALL * this.smooth, -hard, hard) * (this.smooth * side > 0 ? 1 : deep);
    }
    if (at * this.smooth > 0 && force * this.smooth < 0 && this.crossed < CROSSES) force *= clamp(4 - (3 * pace) / FLIES, 0, 1);
    return clamp(force, -1, 1) * this.awake;
  }
}
