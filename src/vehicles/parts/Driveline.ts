/**
 * From the gearbox of a 4x4 to its four wheels: a transfer case, and two axles that can be locked.
 *
 * In 2H the engine turns the rear axle only. In 4H and 4L a chain ties both axles together, so that on average the front wheels turn as fast as the rear ones, whatever the ground wants. In 4L there
 * is one more pair of gears in between. Each axle has an open differential, which gives both wheels the same torque, or it is locked, and then both turn as one.
 *
 * Nothing here is a spring. Every tie is worked out for the end of the small step, together with the tyres, the brakes and the weight of the gears: how must the torque be shared out so that what is
 * tied together turns alike then? So nothing can wind up, chatter or explode. On asphalt the ties are paid for by the tyres, which have to slip.
 */
import { clamp } from '../../core/math';
import type { Chassis } from './Chassis';
import type { Drive } from '../Vehicle';
import type { Wheel } from './Wheel';

/** What the gearbox needs to know of everything behind it: an open differential, or all of this. */
export interface FinalDrive {
  /** Mean speed of the wheels that are turned, rad/s. */
  readonly mean: number;
  /** How many times slower the wheels turn than in high range. */
  readonly reduction: number;
  own(inertia: number, ratio: number): number;
  yields(ratio: number, own: number): number;
  feel(h: number, chassis: Chassis): void;
  turn(h: number, chassis: Chassis, shaft: number, own: number): void;
}

export interface DrivelineNumbers {
  /** Turns of the gearbox for one of the axle's input in low range. */
  low: number;
  /** The teeth of a lock or of the transfer case only find each other while the two sides turn at nearly the same speed, rad/s. */
  meshes: number;
}

/** So much faster or slower than the front axle the rear one may turn for that, as a share. */
const SYNCHRO = 0.06;
/** So close to each other two axles count as tied, rad/s; and so close to what it was given the torque counts as shared out, N m. */
const TIED = 1e-9;
const SHARED = 1e-6;
/** Guesses at most. Two are enough nearly always. Without a slope to go by, the first step to either side is so wide, N m. */
const TRIES = 40;
const FAR = 1000;

/** One wheel in this small step: its speed without any torque on it, what a newton metre adds, and by how much brake and ground can slow it, rad/s. */
interface Turned { wheel: Wheel; free: number; gives: number; held: number }

class Axle {
  locked = false;
  /** How much the mean speed grows with the torque, for each second, if nothing holds the wheels. */
  ease = 0;
  /** What the last call of `speed` found: how much that grows with the torque. */
  slope = 0;
  readonly two: readonly [Turned, Turned];

  constructor(left: Wheel, right: Wheel) {
    const turned = (wheel: Wheel): Turned => ({ wheel, free: 0, gives: 0, held: 0 });
    this.two = [turned(left), turned(right)];
  }

  get mean(): number {
    return (this.two[0].wheel.spin + this.two[1].wheel.spin) / 2;
  }

  /** How much faster the left wheel turns than the right one. */
  get apart(): number {
    return this.two[0].wheel.spin - this.two[1].wheel.spin;
  }

  feel(h: number, chassis: Chassis): void {
    let [inverse, heft] = [0, 0];
    for (const t of this.two) {
      const { wheel: w } = t;
      t.gives = h / w.heft;
      t.free = w.spin - t.gives * w.pull * w.rolling;
      t.held = t.gives * chassis.drag(w);
      inverse += 1 / w.heft;
      heft += w.heft;
    }
    this.ease = this.locked ? 1 / heft : inverse / 4;
  }

  /** Mean speed of its wheels at the end of the step under this torque. */
  speed(torque: number): number {
    const [a, b] = this.two;
    if (this.locked) {
      const [ha, hb] = [1 / a.gives, 1 / b.gives]; // heft over h
      const all = ha + hb;
      const free = (a.free * ha + b.free * hb + torque) / all;
      const held = (a.held * ha + b.held * hb) / all;
      this.slope = Math.abs(free) > held ? 1 / all : 0;
      return free - clamp(free, -held, held);
    }
    const [x, y] = [a.free + (a.gives * torque) / 2, b.free + (b.gives * torque) / 2];
    this.slope = ((Math.abs(x) > a.held ? a.gives : 0) + (Math.abs(y) > b.held ? b.gives : 0)) / 4;
    return (x - clamp(x, -a.held, a.held) + y - clamp(y, -b.held, b.held)) / 2;
  }

  turn(h: number, chassis: Chassis, torque: number): void {
    const [a, b] = this.two;
    let more = 0; // what the lock hands from one side to the other
    if (this.locked) {
      const at = this.speed(torque);
      const needs = ({ free, gives }: Turned, held: number): number => (at - free + held) / gives;
      if (at !== 0) more = (needs(a, Math.sign(at) * a.held) - needs(b, Math.sign(at) * b.held)) / 2;
      else { // the brakes hold both: each as much as it can
        const [ha, hb] = [a.held / a.gives, b.held / b.gives];
        const load = a.free / a.gives + b.free / b.gives + torque;
        const share = ha + hb > 0 ? ha / (ha + hb) : 0.5;
        more = load * share - a.free / a.gives - torque / 2;
      }
    }
    chassis.turnWheel(a.wheel, h, torque / 2 + more);
    chassis.turnWheel(b.wheel, h, torque / 2 - more);
  }
}

export class Driveline implements FinalDrive {
  mean = 0;
  /** What is in. N: neither of the two pairs of gears, while they change places; then nothing pulls. */
  range: Drive | 'N' = '2H';
  /** Which axles shall be locked. */
  readonly lock = { front: false, rear: false };
  /** Both axles are tied together: the chain has found its teeth. */
  four = false;
  /** Torque that goes to the front axle and to the rear one, N m. After a tight turn on asphalt they pull against each other. */
  toFront = 0;
  toRear = 0;
  private readonly front: Axle;
  private readonly rear: Axle;
  private ease = 0;
  /** In this small step: what the gearbox gives, N m at the axles, how the gears themselves resist it, and how steep the line is at the last guess. */
  shaft = 0;
  private gears = 0;
  private steep = 0;

  constructor(private readonly n: DrivelineNumbers, [fl, fr, rl, rr]: readonly Wheel[]) {
    this.front = new Axle(fl!, fr!);
    this.rear = new Axle(rl!, rr!);
  }

  get reduction(): number {
    return this.range === 'N' ? 0 : this.range === '4L' ? this.n.low : 1;
  }

  /** Which axles are. */
  get locked(): { readonly front: boolean; readonly rear: boolean } {
    now.front = this.front.locked;
    now.rear = this.rear.locked;
    return now;
  }

  /** At once, without waiting for the teeth. */
  put(range: Drive): void {
    this.range = range;
    this.four = range !== '2H';
  }

  unlock(): void {
    this.lock.front = this.lock.rear = this.front.locked = this.rear.locked = false;
  }

  own(inertia: number, ratio: number): number {
    return inertia * ratio * ratio;
  }

  yields(ratio: number, own: number): number {
    return (ratio * ratio * this.ease) / (1 + own * this.ease);
  }

  feel(h: number, chassis: Chassis): void {
    const { front, rear, lock, n: { meshes } } = this;
    // teeth only find each other at nearly the same speed, but let go at any
    front.locked = lock.front && (front.locked || Math.abs(front.apart) < meshes);
    rear.locked = lock.rear && (rear.locked || Math.abs(rear.apart) < meshes);
    // the transfer case has rings that rub both sides to the same speed first, so that it goes in while driving
    this.four = this.range !== '2H' && (this.four || Math.abs(front.mean - rear.mean) < meshes + SYNCHRO * Math.abs(front.mean));
    front.feel(h, chassis);
    rear.feel(h, chassis);
    this.ease = this.four ? 1 / (1 / front.ease + 1 / rear.ease) : rear.ease;
    this.mean = this.four ? (front.mean + rear.mean) / 2 : rear.mean;
  }

  turn(h: number, chassis: Chassis, shaft: number, own: number): void {
    const { front, rear, mean } = this;
    this.shaft = shaft;
    this.gears = own / h;
    if (this.four) {
      this.toFront = this.solve(this.toFront, TIED);
      this.toRear = shaft - this.toFront - this.gears * (front.speed(this.toFront) - mean);
    } else {
      this.toFront = 0;
      this.toRear = this.solve(this.toRear, SHARED);
    }
    front.turn(h, chassis, this.toFront);
    rear.turn(h, chassis, this.toRear);
  }

  /**
   * How far a guess is off, which only ever grows with the guess. In 4H: if so much torque goes to the front, and to the rear the rest less what the gears themselves take to follow, how much faster
   * is the front axle then? In 2H: if so much goes to the rear axle, how much more is that, with what the gears take, than the gearbox gives?
   */
  private off(guess: number): number {
    const { front, rear, gears, shaft, mean } = this;
    if (this.four) {
      const y = front.speed(guess);
      const ahead = y - rear.speed(shaft - guess - gears * (y - mean));
      this.steep = front.slope + rear.slope * (1 + gears * front.slope);
      return ahead;
    }
    const more = guess + gears * (rear.speed(guess) - mean) - shaft;
    this.steep = 1 + gears * rear.slope;
    return more;
  }

  /** The guess that is off by nothing. The line is straight but for a few bends, where a brake begins to hold a wheel. So the next guess is mostly exact, and if not, the two sides close in on it. */
  private solve(guess: number, exact: number): number {
    let low = -Infinity;
    let high = Infinity;
    let x = guess;
    for (let k = 0; k < TRIES; k++) {
      const off = this.off(x);
      if (Math.abs(off) <= exact) return x;
      if (off > 0) high = x;
      else low = x;
      const next = this.steep > 0 ? x - off / this.steep : off > 0 ? -Infinity : Infinity;
      if (next > low && next < high) x = next;
      else if (low > -Infinity && high < Infinity) x = (low + high) / 2;
      else x = off > 0 ? x - FAR * 2 ** k : x + FAR * 2 ** k;
    }
    return x;
  }
}

/** What `locked` answers with. */
const now = { front: false, rear: false };
