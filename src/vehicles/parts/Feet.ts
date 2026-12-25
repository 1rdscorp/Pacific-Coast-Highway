/**
 * The driver's feet, and the hand on the gear selector.
 *
 * Real pedals do what they do. A key is only down or up, so for keys the game plays a careful pair of feet: a tap is gentle, and
 * the pedal goes further down the longer the key is held. The selector follows the pedals: throttle to go forward; brake to stop,
 * and once more to go backwards.
 */
import { clamp, lerp } from '../../core/math';
import type { DriveInput } from '../../input/Input';
import type { Chassis } from './Chassis';

export type Selector = 'P' | 'R' | 'N' | 'D';

/** Points of [seconds, how far down a pedal is, 0 to 1]. */
type Way = [number, number][];

export interface FeetNumbers {
  pedals: {
    /** The throttle when pulling away, and from `cruising` m/s on. In reverse it goes down no further than `reverse`. */
    pullAway: Way; cruise: Way; cruising: number; reverse: number;
    brake: Way;
    /** Seconds from the floor back up. `change`: of the brake when the throttle is pressed instead, if that is another time. */
    release: { throttle: number; brake: number; change?: number };
  };
  /** With real pedals, the brake has to go this far down to select reverse. With keys, it has to be held for `reverseKey` seconds. */
  reversePedal: number;
  reverseKey: number;
}

/** The vehicle has stopped when its wheels turn slower than this, m/s. */
const STILL = 0.12;
/** After that its body may rock on its springs this fast, m/s. */
const ROCKING = 0.5;

export class Feet {
  /** How far the pedals are down, 0 to 1. */
  throttle = 0;
  brake = 0;
  /** Stopped with the brake: it holds the vehicle until the throttle is touched, so nobody has to keep the key down. */
  holding = false;
  private standing = true;
  /** The brake has been let go since the vehicle stopped. Pressing it again then means: go backwards. For how long it has been, seconds. */
  private released = true;
  private pressed = 0;

  constructor(private readonly n: FeetNumbers, private readonly box: { readonly selector: Selector; select(s: Selector): void }, private readonly chassis: Chassis) {}

  /** A brake key still held down from before must not mean: go backwards. */
  reset(): void {
    this.throttle = this.brake = this.pressed = 0;
    this.holding = this.standing = this.released = false;
  }

  /** Once per tick, after the wheels have felt the ground. */
  move(dt: number, input: DriveInput): void {
    this.choose(input, dt);
    // in reverse the brake key drives and the throttle key brakes; a light touch of the brake always brakes
    const reverse = this.box.selector === 'R';
    const firm = input.brake > this.n.reversePedal;
    const go = reverse ? (firm ? input.brake : 0) : input.throttle;
    const stop = reverse ? Math.max(input.throttle, firm ? 0 : input.brake) : input.brake;
    if (input.analog) {
      this.throttle = go;
      this.brake = stop;
      return;
    }
    const { pullAway, cruise, cruising, brake, release, reverse: most } = this.n.pedals;
    const goes = lerp(further(pullAway, this.throttle, dt), further(cruise, this.throttle, dt), clamp(Math.abs(this.chassis.forward) / Math.max(cruising, 0.1), 0, 1));
    this.throttle = press(this.throttle, stop > 0 ? 0 : reverse ? Math.min(go, most) : go, goes, release.throttle, dt);
    this.brake = press(this.brake, stop, further(brake, this.brake, dt), go > 0 ? release.change ?? release.brake : release.brake, dt);
  }

  private choose(input: DriveInput, dt: number): void {
    const { box, chassis } = this;
    const go = input.throttle > 0.02;
    if (go) this.holding = false;
    const pace = Math.hypot(chassis.forward, chassis.leftward);
    // it stands once its wheels do, and goes on standing while the brakes hold it and only the body still rocks on its springs
    const held = this.holding || box.selector === 'P';
    if (pace < ROCKING && chassis.wheels.every((w) => Math.abs(w.spin) * w.spec.radius < STILL)) this.standing = true;
    else if (pace > ROCKING || !held) this.standing = false;
    const firm = input.brake > this.n.reversePedal;
    this.released = this.standing && (this.released || !firm);
    this.pressed = firm && this.released ? this.pressed + dt : 0;
    if (!this.standing) return;
    if (go) box.select('D');
    else if (input.handbrake) box.select('P');
    else if (this.pressed > (input.analog || box.selector === 'R' ? 0 : this.n.reverseKey)) box.select('R');
    else if (this.brake > 0.05) this.holding = true;
    if (box.selector === 'R' || box.selector === 'P') this.holding = false; // parked, it needs no brake
  }
}

/** Moves a pedal towards where a key wants it: down as far as `goes`, or back up, which takes `release` seconds from the floor. */
function press(now: number, wanted: number, goes: number, release: number, dt: number): number {
  return wanted > now ? Math.min(wanted, Math.max(now, goes)) : Math.max(wanted, now - dt / release);
}

/** Where a pedal is `dt` seconds later on its way down through a list of [seconds, how far down]. At the end of the list it stays. */
function further(way: Way, now: number, dt: number): number {
  const last = way.length - 1;
  if (last < 1) return way[0]![1];
  const down = (k: number) => way[k]![1] + k * 1e-4; // where the list lets it rest it creeps on, to know how long it has been there
  let k = 1;
  while (k < last && down(k) <= now) k++;
  const share = (now - down(k - 1)) / Math.max(down(k) - down(k - 1), 1e-6);
  const time = lerp(way[k - 1]![0], way[k]![0], share) + dt;
  while (k < last && time > way[k]![0]) k++;
  return lerp(down(k - 1), down(k), clamp((time - way[k - 1]![0]) / Math.max(way[k]![0] - way[k - 1]![0], 1e-6), 0, 1));
}
