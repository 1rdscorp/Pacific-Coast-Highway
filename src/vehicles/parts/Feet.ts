/**
 * The driver's feet, and the hand on the gear selector.
 *
 * Real pedals do what they do. A key is only down or up, so for keys the game plays a careful pair of feet: a tap is gentle, and
 * the pedal goes further down the longer the key is held. The selector follows the pedals: throttle to go forward; brake to stop,
 * and once more to go backwards. Then the brake pedal drives, and the throttle brakes. Whoever moves the selector by hand gets a vehicle like
 * any other: in reverse the throttle backs it up and the brake stops it.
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
    /** The throttle in the low range of a 4x4, forwards and in reverse: there it asks for a pace, so the foot goes down much more slowly. `release`: seconds from the floor. */
    crawl?: { way: Way; release: number };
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
/** In the low range the brakes catch it when it rolls back this fast, m/s, against the gear that it is in. */
const ROLLS_BACK = 0.12;
/** After that its body may rock on its springs this fast, m/s. */
const ROCKING = 0.5;
/** In the low range it creeps off when the brake is let go. For no longer than this, seconds, that still belongs to the stop before. */
const SAME_STOP = 2.3;
/** But not where the nose points down by more than this, metres per metre: brake, roll a little and brake again is how one comes down a steep hill, and nobody wants to go back up it. */
const STEEP = 0.1;
/**
 * Who hangs on rocks has stopped as well, though a wheel in the air may go on turning, and the body may rock. So it is in the low range when the vehicle has got no further than this for so many seconds, metres, and the
 * throttle has turned a wheel so much faster than the ground passes under it, m/s.
 */
const HANGS = { within: 0.5, seconds: 2, spins: 0.25 };
/** Whoever drives over rocks with two feet presses the brake against the throttle, to catch a wheel that spins. When both have been down for longer than this, seconds, he wants to be held there, and not to go backwards. */
const BOTH = 0.3;
/** In the low range a foot on the brake often holds the vehicle on a hill, harder now and softer then. Only further up than this it has been let go. */
const LET_GO = 0.05;

export class Feet {
  /** How far the pedals are down, 0 to 1. */
  throttle = 0;
  brake = 0;
  /** Stopped with the brake: it holds the vehicle until the throttle is touched, so nobody has to keep the key down. */
  holding = false;
  /** In the low range of a 4x4 it does not: as soon as the brake is let go the vehicle creeps off, which is how one climbs over rocks. Only where it would roll back instead, the brakes catch it. */
  creeps = false;
  /** Hill descent control is on: then too the brake only makes it slower. */
  descends = false;
  private standing = true;
  /** The brake has been let go since the vehicle stopped. Pressing it again then means: go backwards. For how long it has been, seconds. */
  private released = true;
  private pressed = 0;
  /** The place from which the vehicle does not get away: how far ahead of it it is, metres, for how long it has been there, seconds, and whether the throttle has made a wheel spin there. */
  private readonly spot = { ahead: 0, seconds: 0, spins: false };
  /** For how long the vehicle has been creeping off since it stood, without a foot on the brake, seconds. */
  private crept = 0;
  /** For how long both pedals have been down, seconds. */
  private both = 0;
  /** Reverse was selected by hand. */
  private byHand = false;
  /** The throttle has backed the vehicle up to where it is parked now. It has to be let go once before it means: go forward. */
  private backedUp = false;

  constructor(private readonly n: FeetNumbers, private readonly box: { readonly selector: Selector; select(s: Selector): void }, private readonly chassis: Chassis) {}

  /** A brake key still held down from before must not mean: go backwards. */
  reset(): void {
    this.throttle = this.brake = this.pressed = this.both = this.spot.ahead = this.spot.seconds = 0;
    this.holding = this.standing = this.released = this.byHand = this.backedUp = this.spot.spins = false;
  }

  /** Parks the vehicle, whatever the driver is doing at the moment. Going on in either direction takes a pedal that is pressed anew. */
  park(): void {
    const backedUp = this.reversedByHand;
    this.reset();
    this.backedUp = backedUp;
    this.box.select('P');
  }

  /**
   * The driver moves the selector by hand. The brakes then hold the vehicle until the throttle is pressed, but one that is backing up already
   * goes on.
   */
  select(to: 'D' | 'R'): void {
    this.holding = this.standing || this.box.selector !== to;
    this.byHand = to === 'R';
    this.box.select(to);
    this.released = false;
  }

  /** In reverse, and the throttle backs it up. */
  get reversedByHand(): boolean {
    return this.box.selector === 'R' && this.byHand;
  }

  /** Auto-drive takes over the pedals, and knows only how they work without a hand on the selector. */
  handsOff(): void {
    this.byHand = false;
  }

  /** Once per tick, after the wheels have felt the ground. */
  move(dt: number, input: DriveInput): void {
    this.choose(input, dt);
    // in a reverse that the brake key has selected, it drives and the throttle key brakes; a light touch of the brake always brakes
    const reverse = this.box.selector === 'R';
    const crossed = reverse && !this.straight(input);
    const { reversePedal } = this.n;
    const firm = input.brake > reversePedal;
    const drives = input.pedals === 'real' ? (input.brake - reversePedal) / (1 - reversePedal) : input.brake; // from there on a trigger starts from nothing
    const go = crossed ? (firm ? drives : 0) : input.throttle;
    const stop = crossed ? Math.max(input.throttle, firm ? 0 : input.brake) : input.brake;
    if (input.pedals === 'real') {
      this.throttle = go;
      this.brake = stop;
      return;
    }
    const { pullAway, cruise, cruising, brake, release, reverse: most, crawl } = this.n.pedals;
    const time = dt * (input.quick?.feet ?? 1); // quicker feet get further in the same time
    if (this.creeps && crawl) this.throttle = press(this.throttle, stop > 0 ? 0 : go, further(crawl.way, this.throttle, time), stop > 0 ? release.throttle : crawl.release, time);
    else {
      const goes = lerp(further(pullAway, this.throttle, time), further(cruise, this.throttle, time), clamp(Math.abs(this.chassis.forward) / Math.max(cruising, 0.1), 0, 1));
      this.throttle = press(this.throttle, stop > 0 ? 0 : reverse ? Math.min(go, most) : go, goes, release.throttle, time);
    }
    this.brake = press(this.brake, stop, further(brake, this.brake, time), go > 0 ? release.change ?? release.brake : release.brake, time);
  }

  /** In reverse too the pedals do what they do in any vehicle. */
  private straight(input: DriveInput): boolean {
    return this.byHand || input.reverse === 'selector';
  }

  /** It hangs, and its driver has tried to get on. */
  private hangs(dt: number, go: boolean): boolean {
    const { spot, chassis } = this;
    spot.ahead += chassis.forward * dt;
    spot.seconds += dt;
    if (Math.abs(spot.ahead) > HANGS.within) {
      spot.ahead = spot.seconds = 0;
      spot.spins = false;
    }
    spot.spins ||= go && chassis.wheels.some((w) => Math.abs(w.spin) * w.spec.radius > Math.abs(chassis.passing(w)) + HANGS.spins);
    return spot.spins && spot.seconds > HANGS.seconds;
  }

  private choose(input: DriveInput, dt: number): void {
    const { box, chassis } = this;
    const straight = this.straight(input);
    if (input.throttle < 0.02) this.backedUp = false;
    const go = input.throttle > 0.02 && !this.backedUp;
    if (go) this.holding = false;
    const pace = Math.hypot(chassis.forward, chassis.leftward);
    const back = box.selector === 'D' ? -chassis.forward : box.selector === 'R' ? chassis.forward : 0;
    if (this.creeps && back > ROLLS_BACK && back < ROCKING && Math.max(input.throttle, input.brake) < 0.02) this.holding = true;
    // it stands once its wheels do, and goes on standing while the brakes hold it and only the body still rocks on its springs
    const held = this.holding || box.selector === 'P';
    if (pace < ROCKING && chassis.wheels.every((w) => Math.abs(w.spin) * w.spec.radius < STILL)) this.standing = true;
    else if (pace > ROCKING || !held) this.standing = false;
    const stopped = this.standing || (this.creeps && this.hangs(dt, go) && pace < ROCKING);
    const firm = input.brake > this.n.reversePedal;
    if (stopped) this.crept = 0;
    else if (!firm) this.crept += dt;
    if (stopped) this.released ||= this.creeps ? input.brake < LET_GO : !firm;
    else if (!firm || go || pace > ROCKING) this.released &&= this.creeps && !go && !this.descends && chassis.slope > -STEEP && this.crept < SAME_STOP; // it has crept off, and the brake only stops it again
    this.both = go && input.brake > LET_GO ? this.both + dt : 0;
    if (this.creeps && this.both > BOTH) this.released = false;
    this.pressed = this.standing && firm && this.released ? this.pressed + dt : 0;
    if (!this.standing) return;
    if (go) {
      if (box.selector !== 'R' || !straight) box.select('D');
    } else if (input.handbrake) box.select('P');
    else if (!straight && this.pressed > (box.selector === 'R' || (input.pedals === 'real' && !this.creeps) ? 0 : this.n.reverseKey)) box.select('R');
    else if (this.brake > 0.05) this.holding = !this.creeps;
    if (box.selector !== 'R') this.byHand = false;
    if (box.selector === 'P' || (box.selector === 'R' && !straight)) this.holding = false; // parked, it needs no brake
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
