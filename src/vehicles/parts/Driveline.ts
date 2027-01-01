/**
 * From the gearbox of a 4x4 to its four wheels: a transfer case, and two axles that can be locked.
 *
 * In 2H the engine turns the rear axle only. In 4H and 4L a chain ties both axles together, so that on average the front wheels turn as fast as the rear ones, whatever the ground wants. In 4L there is one more pair of
 * gears in between. Each axle has an open differential, which gives both wheels the same torque, or it is locked, and then both turn as one.
 *
 * Nothing here is a spring. Every tie is worked out for the end of the small step, together with the tyres, the brakes and the weight of the gears: how must the torque be shared out so that what is tied together turns
 * alike then? So nothing can wind up, chatter or explode. On asphalt the ties are paid for by the tyres, which have to slip.
 */
import { clamp } from '../../core/math';
import type { Chassis } from './Chassis';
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

/** So close to each other two axles count as tied, rad/s. */
const EXACT = 1e-9;
const TRIES = 40;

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
  /** Asked for by the driver. */
  range: '2H' | '4H' | '4L' = '2H';
  readonly lock = { front: false, rear: false };
  /** What has found its teeth already. */
  four = false;
  /** Torque that goes to the front axle and to the rear one, N m. Standing on asphalt after a tight turn they pull against each other. */
  toFront = 0;
  toRear = 0;
  private readonly front: Axle;
  private readonly rear: Axle;
  private ease = 0;

  constructor(readonly n: DrivelineNumbers, [fl, fr, rl, rr]: readonly Wheel[]) {
    this.front = new Axle(fl!, fr!);
    this.rear = new Axle(rl!, rr!);
  }

  get reduction(): number {
    return this.range === '4L' ? this.n.low : 1;
  }

  get locked(): { front: boolean; rear: boolean } {
    return { front: this.front.locked, rear: this.rear.locked };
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
    this.four = this.range !== '2H' && (this.four || Math.abs(front.mean - rear.mean) < meshes);
    front.feel(h, chassis);
    rear.feel(h, chassis);
    this.ease = this.four ? 1 / (1 / front.ease + 1 / rear.ease) : rear.ease;
    this.mean = this.four ? (front.mean + rear.mean) / 2 : rear.mean;
  }

  turn(h: number, chassis: Chassis, shaft: number, own: number): void {
    const { front, rear, mean } = this;
    const gears = own / h;
    if (this.four) {
      // How much has to go to the front so that both axles end up at the same speed? The rear gets the rest, less what the gears themselves take to follow.
      this.toFront = solve((t) => {
        const y = front.speed(t);
        const grows = front.slope;
        const off = y - rear.speed(shaft - t - gears * (y - mean));
        steep = grows + rear.slope * (1 + gears * grows);
        return off;
      }, this.toFront);
      this.toRear = shaft - this.toFront - gears * (front.speed(this.toFront) - mean);
    } else {
      this.toFront = 0;
      this.toRear = solve((t) => {
        const off = t + gears * (rear.speed(t) - mean) - shaft;
        steep = 1 + gears * rear.slope;
        return off;
      }, this.toRear, 1e-6);
    }
    front.turn(h, chassis, this.toFront);
    rear.turn(h, chassis, this.toRear);
  }
}

/** How steep the line is at the place that `solve` has just asked about. */
let steep = 0;

/** Where a line that only ever rises crosses zero. It is straight but for a few bends, where a brake begins to hold a wheel. So the next guess is mostly exact, and if not, the two sides close in on it. */
function solve(line: (x: number) => number, guess: number, exact = EXACT): number {
  let [low, high] = [-Infinity, Infinity];
  let x = guess;
  for (let k = 0; k < TRIES; k++) {
    tries++;
    const off = line(x);
    if (Math.abs(off) <= exact) return x;
    if (off > 0) high = x;
    else low = x;
    const next = steep > 0 ? x - off / steep : off > 0 ? -Infinity : Infinity;
    if (next > low && next < high) x = next;
    else if (Number.isFinite(low) && Number.isFinite(high)) x = (low + high) / 2;
    else x = off > 0 ? x - 1000 * 2 ** k : x + 1000 * 2 ** k;
  }
  return x;
}
/** For measurements. */
export let tries = 0;
