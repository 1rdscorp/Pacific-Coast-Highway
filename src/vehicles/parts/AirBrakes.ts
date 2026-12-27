/**
 * The air brakes of a truck and its trailer.
 *
 * Air has to flow before anything happens. The pedal only opens a valve; then the pressure travels down the hoses, the trailer's
 * last of all, and fills the chamber that pushes the shoes against the drum. Every use costs air, which a compressor on the engine
 * makes up for. The parking brakes work the other way round: strong springs put them on and air holds them off, so a truck that
 * runs out of air stops by itself.
 *
 * All that braking ends up as heat in the drums. A drum can take a lot and gives it off slowly. Hot brakes hold less, in two ways:
 * the lining loses its grip, and the drum grows away from the shoes until the chamber has no travel left to press them on. The
 * second takes away the emergency stop first, while the brakes still seem fine on the hill.
 *
 * Pressures are in psi, as on the gauges.
 */
import { clamp, damp } from '../../core/math';
import type { Noise } from '../Vehicle';
import type { BrakeHelp } from './Brakes';
import type { Chassis } from './Chassis';
import { table } from './Engine';
import type { Wheel } from './Wheel';

/** One pair of hoses and what hangs on it. */
export interface BrakeLine {
  /** Holding torque of one brake for every psi that presses its shoes on, N m. */
  torque: number;
  /** Seconds until the pressure arrives at all, and half-lives with which the chamber fills and empties. */
  wait: number; fill: number; empty: number;
  /** Heat that one brake takes for every degree Celsius, J, and gives off for every degree, W: standing, and more for every m/s. */
  heat: number;
  cooling: { still: number; moving: number };
  /** No two brakes pull alike: share of `torque` that each wheel gets, in the order of the wheels. */
  shares: number[];
  /** Which of them have parking springs. */
  springs: boolean[];
}

export interface AirBrakeNumbers {
  /** What the pedal asks for: [how far it is down, 0 to 1, psi]. There is never more than what is in the tanks. */
  pedal: [number, number][];
  /** Half-lives with which the valve under the pedal opens and closes, seconds. */
  valve: { opens: number; closes: number };
  /** How hard the shoes press: [psi in the chamber, psi that count]. The first few only bring them to the drum. */
  press: [number, number][];
  /** A drum brake holds less the faster the wheel turns: by this share at 60 mph. */
  speedLoss: number;
  lines: { front: BrakeLine; drive: BrakeLine; trailer: BrakeLine };
  /**
   * Litres: the tanks of the front and the drive axles, the one on the trailer, and what one brake chamber and one parking spring take.
   * The trailer's tank fills up from the tractor's with a half-life of `trailerFills` seconds.
   */
  tanks: { front: number; drive: number; trailer: number; chamber: number; spring: number; trailerFills: number };
  /** Litres of air it takes in for each turn of the engine, and the pressures at which it starts and stops pumping. */
  compressor: { liters: number; on: number; off: number };
  /** The lamp and the buzzer come on below this pressure. */
  warning: number;
  /**
   * The parking springs press like this many psi of the pedal, and are off from `off` psi on. Half-lives with which their chambers fill
   * and empty. When the tanks fall below `pops`, a valve lets all of that air out at once, and stays open until the driver releases it,
   * which he can from `ready` psi on.
   */
  parking: { press: number; off: number; empty: number; fill: number; pops: number; ready: number };
  /**
   * Anti-lock control lets pressure go once a wheel turns this much slower than it rolls, and builds it up again below the other: quickly
   * to this share of the pressure at which the wheel began to lock, then slowly. All rates in psi per second. Below `offBelow` m/s the
   * wheels may lock. Its valves sit next to the brakes, so the air gets out with a half-life of `empty` seconds.
   */
  abs: { release: number; apply: number; letGo: number; quick: number; upTo: number; slow: number; offBelow: number; empty: number };
  heat: {
    /** Temperature of the air, and of the brakes at the start of a drive, degrees Celsius. */
    air: number;
    start: number;
    /** Friction of the lining: [degrees Celsius, share of what it is when warm]. */
    friction: [number, number][];
    /** Most pressure that still reaches the shoes: with a cold drum, and less by so much for every degree Celsius, psi. */
    travel: { cold: number; perDegree: number };
  };
}

/** What one litre of air at outside pressure does to a tank of one litre, psi. */
const ATMOSPHERE = 14.7;
/** 60 mph in m/s. */
const SIXTY = 26.8;

/** No tank ever holds more than this, psi: anti-lock control is not needed. */
const MOST = 150;
/**
 * What is to be heard of the air. The valve under the pedal blows out what was in the hoses: that is heard once a third of it has gone, if there were more than so many psi, and is as loud as it gets
 * from `full` psi on. Each time the anti-lock system lets air out there is a short hiss, this strong, but not more often than every so many seconds.
 */
const HEARD = { gone: 0.67, least: 4, full: 45, antiLock: 0.12, every: 0.07 };

/** Air in a chamber, in psi times its size. The first few psi push it out to its full size, and that takes air as well. */
const holds = (psi: number): number => psi + ATMOSPHERE * Math.min(1, psi / 7);

/** The brake at one end of an axle. */
class Unit {
  /** Pressure in its chamber, and in the one that holds the parking springs back. */
  pressure = 0;
  springs = 120;
  /** The most that anti-lock control allows, and where the wheel last began to lock, psi. */
  most = MOST;
  locked = MOST;
  readonly share: number;
  readonly parks: boolean;

  /** `heat` is the temperature of the drum, degrees Celsius. */
  constructor(readonly wheel: Wheel, readonly line: BrakeLine, place: number, public heat: number) {
    this.share = line.shares[place]!;
    this.parks = line.springs[place]!;
  }
}

/** Pressures ask for something now, and the hoses pass it on a moment later. */
class Hose {
  private readonly waiting: number[];
  private at = 0;

  constructor(readonly line: BrakeLine, dt: number) {
    this.waiting = Array.from({ length: Math.max(1, Math.round(line.wait / dt)) }, () => 0);
  }

  pass(pressure: number): number {
    const { waiting } = this;
    const out = waiting[this.at]!;
    waiting[this.at] = pressure;
    this.at = (this.at + 1) % waiting.length;
    return out;
  }

  clear(): void {
    this.waiting.fill(0);
  }
}

export class AirBrakes {
  /** In the tanks. */
  front: number;
  drive: number;
  trailer: number;
  /** At the pedal's valve. */
  applied = 0;
  /** The anti-lock system is working under the driver's foot. The tractor's can be switched off; the trailer has one of its own. */
  active = false;
  off = false;
  /** There was too little air to hold the parking springs back, so they are on until somebody releases them. */
  popped = false;
  /** Told of everything that can be heard, and how strong it is, 0 to 1. */
  heard: (what: Noise, strength: number) => void = () => {};
  /** The compressor is at work. */
  pumping = false;
  /** The highest pressure at the pedal since its air was last heard, and that of the tick before, psi; whether the parking springs are on; and seconds since the anti-lock system was heard. */
  private highest = 0;
  private before = 0;
  private springsOn = true;
  private hissed = 0;
  private readonly tractorUnits: Unit[];
  private readonly trailerUnits: Unit[];
  private readonly hoses: { front: Hose; drive: Hose; trailer: Hose };

  constructor(private readonly n: AirBrakeNumbers, tractor: Chassis, trailer: Chassis, dt: number) {
    const { lines, heat, compressor } = n;
    this.front = this.drive = this.trailer = compressor.off;
    const units = (wheels: Wheel[], line: BrakeLine) => wheels.map((w, i) => new Unit(w, line, i, heat.start));
    this.tractorUnits = [...units(tractor.wheels.filter((w) => w.spec.steered), lines.front), ...units(tractor.wheels.filter((w) => !w.spec.steered), lines.drive)];
    this.trailerUnits = units(trailer.wheels, lines.trailer);
    this.hoses = { front: new Hose(lines.front, dt), drive: new Hose(lines.drive, dt), trailer: new Hose(lines.trailer, dt) };
  }

  /** Full tanks, and the parking brake on or off. At the start of a new drive the drums are as warm as after a while on the road. */
  reset(parked: boolean, start: boolean): void {
    const { compressor, heat } = this.n;
    this.front = this.drive = this.trailer = compressor.off;
    this.applied = this.highest = this.before = 0;
    this.active = this.pumping = this.popped = false;
    this.springsOn = parked;
    for (const u of [...this.tractorUnits, ...this.trailerUnits]) {
      u.pressure = 0;
      u.most = u.locked = MOST;
      u.springs = parked ? 0 : compressor.off;
      if (start) u.heat = heat.start;
    }
    for (const h of Object.values(this.hoses)) h.clear();
  }

  /** The lower of the two gauges. */
  get least(): number {
    return Math.min(this.front, this.drive);
  }

  get low(): boolean {
    return this.least < this.n.warning;
  }

  /** What a brake that is this hot has left for an emergency stop, 0 to 1. */
  left(celsius: number): number {
    const { heat, press, pedal } = this.n;
    const most = (at: number) => table(press, Math.min(table(pedal, 1), heat.travel.cold - heat.travel.perDegree * (at - heat.air))) * table(heat.friction, at);
    return most(celsius) / most(93);
  }

  /** The hottest drum, degrees Celsius: of the whole truck, or without a trailer that was left behind. */
  hottestOf(coupled: boolean): number {
    let most = -Infinity;
    for (const u of this.tractorUnits) most = Math.max(most, u.heat);
    if (coupled) for (const u of this.trailerUnits) most = Math.max(most, u.heat);
    return most;
  }
  get hottest(): number {
    return this.hottestOf(true);
  }

  /** Drum temperatures, degrees Celsius, and pressures at the brakes, in the order of the wheels, tractor first. */
  get heats(): number[] {
    return [...this.tractorUnits, ...this.trailerUnits].map((u) => u.heat);
  }
  get pressures(): number[] {
    return [...this.tractorUnits, ...this.trailerUnits].map((u) => u.pressure);
  }

  /** There is enough air to let the parking springs go. */
  get ready(): boolean {
    return this.least >= this.n.parking.ready;
  }

  /** Lets the parking springs go again after there was too little air, once there is enough. */
  release(): void {
    if (this.ready) this.popped = false;
  }

  /** For tests: brings all drums to a temperature, or one of them; and leaves only so much air in the tanks. */
  warm(celsius: number, only?: number): void {
    [...this.tractorUnits, ...this.trailerUnits].forEach((u, i) => { if (only === undefined || i === only) u.heat = celsius; });
  }
  vent(psi: number): void {
    this.front = this.drive = this.trailer = psi;
  }

  /** Once per tick while the truck is parked and everything stands still: the compressor goes on, and the drums cool. */
  rest(dt: number, coupled: boolean, rpm: number): void {
    this.pump(dt, rpm, coupled);
    for (const u of [...this.tractorUnits, ...this.trailerUnits]) this.cool(u, dt, 0);
  }

  /** Once per tick, after the wheels have felt the ground. `pedal` is 0 to 1, `rpm` the engine's speed. */
  apply(dt: number, pedal: number, parking: boolean, coupled: boolean, rpm: number, help: BrakeHelp): void {
    const { n, hoses } = this;
    this.pump(dt, rpm, coupled);
    const wanted = Math.min(table(n.pedal, pedal), Math.max(this.front, this.drive));
    this.applied += (wanted - this.applied) * damp(wanted > this.applied ? n.valve.opens : n.valve.closes, dt);
    const asked = this.applied;
    this.active = false;
    const springsOn = parking || this.popped;
    this.listen(dt, springsOn);
    const [front, drive, trailer] = [hoses.front.pass(Math.min(asked, this.front)), hoses.drive.pass(Math.min(asked, this.drive)), hoses.trailer.pass(coupled ? Math.min(asked, this.drive) : 0)];
    for (const u of this.tractorUnits) this.control(u, dt, !this.off);
    for (const u of this.trailerUnits) this.control(u, dt, true);
    this.tractorUnits.forEach((u, i) => {
      const used = this.fill(u, u.line === n.lines.front ? front : drive, springsOn ? 0 : this.drive, dt, help.add[i]!, this.tractorUnits);
      if (u.line === n.lines.front) this.front -= used / n.tanks.front;
      else this.drive -= used / n.tanks.drive;
    });
    for (const u of this.trailerUnits) this.trailer -= this.fill(u, Math.min(trailer, this.trailer), springsOn || !coupled ? 0 : this.trailer, dt, 0, this.trailerUnits) / n.tanks.trailer;
  }

  /** Tells what is to be heard of the foot brake and of the parking brake. */
  private listen(dt: number, springsOn: boolean): void {
    this.hissed += dt;
    if (this.applied >= this.before) this.highest = Math.max(this.highest, this.applied);
    else if (this.applied < HEARD.gone * this.highest) {
      if (this.highest > HEARD.least) this.heard('brakeAir', Math.min(1, this.highest / HEARD.full));
      this.highest = 0; // the rest of that air is the same hiss
    }
    this.before = this.applied;
    if (springsOn !== this.springsOn) this.heard(springsOn ? 'parkingBrakeOn' : 'parkingBrakeOff', Math.min(1, this.drive / this.n.parking.off));
    this.springsOn = springsOn;
  }

  /** The compressor fills the emptier tank first, and the tractor shares with the trailer. */
  private pump(dt: number, rpm: number, coupled: boolean): void {
    const { compressor, tanks, parking } = this.n;
    if (this.drive < parking.pops) this.popped = true;
    if (this.least < compressor.on) this.pumping = true;
    else if (this.least >= compressor.off) {
      if (this.pumping) this.heard('airDryer', 1); // it blows out the water that it has taken from the air
      this.pumping = false;
    }
    if (this.pumping) {
      const air = (compressor.liters * rpm * dt * ATMOSPHERE) / 60;
      if (this.front < this.drive) this.front += air / tanks.front;
      else this.drive += air / tanks.drive;
    }
    if (!coupled || this.drive <= this.trailer) return; // a valve keeps the trailer's air from flowing back
    const passes = (this.drive - this.trailer) * damp(tanks.trailerFills, dt);
    const both = tanks.drive + tanks.trailer;
    this.drive -= (passes * tanks.trailer) / both;
    this.trailer += (passes * tanks.drive) / both;
  }

  /** Anti-lock control for one wheel. */
  private control(u: Unit, dt: number, on: boolean): void {
    const { abs } = this.n;
    const { wheel } = u;
    const pace = Math.abs(wheel.vx);
    if (!on || wheel.brake <= 0 || pace < abs.offBelow || wheel.load <= 0) {
      u.most = u.locked = MOST;
      return;
    }
    const slip = 1 - Math.abs(wheel.spin * wheel.rolling) / pace;
    const { best } = wheel.water;
    if (slip > abs.release * best) {
      if (u.most > u.pressure) {
        u.locked = u.most = u.pressure;
        if (this.hissed > HEARD.every) {
          this.heard('brakeAir', HEARD.antiLock);
          this.hissed = 0;
        }
      }
      u.most = Math.max(2, u.most - abs.letGo * dt);
    } else if (slip < abs.apply * best && u.most < MOST) u.most += (u.most < abs.upTo * u.locked ? abs.quick : abs.slow) * dt;
  }

  /** Moves the pressures of one brake on and sets its wheel's holding torque. Returns the air it took, as litres times psi. */
  private fill(u: Unit, asked: number, holdsOff: number, dt: number, extra: number, all: Unit[]): number {
    const { n } = this;
    const { wheel, line } = u;
    // both wheels of a rear axle get what the one with less grip can take: that keeps the tail in line
    const most = wheel.spec.steered ? u.most : Math.min(u.most, all.find((q) => q.wheel === wheel.twin)!.most);
    if (most < asked - 1) this.active = true;
    const [before, springsBefore] = [holds(u.pressure), holds(u.springs)];
    const go = (now: number, to: number, fill: number, empty: number) => now + (to - now) * damp(to > now ? fill : empty, dt);
    // the valves of the anti-lock system sit next to the brakes and let the air out there
    u.pressure = most < asked ? go(u.pressure, most, line.fill, n.abs.empty) : go(u.pressure, asked, line.fill, line.empty);
    if (u.parks) u.springs = go(u.springs, holdsOff, n.parking.fill, n.parking.empty);

    const { friction, travel, air } = n.heat;
    const shoes = table(n.press, Math.min(u.pressure, travel.cold - travel.perDegree * (u.heat - air)));
    const springs = u.parks ? n.parking.press * clamp(1 - u.springs / n.parking.off, 0, 1) : 0;
    const slower = 1 - (n.speedLoss * Math.abs(wheel.spin * wheel.rolling)) / SIXTY;
    wheel.brake = Math.max(shoes, springs) * line.torque * u.share * slower * table(friction, u.heat) + extra;

    this.cool(u, dt, wheel.brake * Math.abs(wheel.spin));
    return n.tanks.chamber * Math.max(0, holds(u.pressure) - before) + n.tanks.spring * Math.max(0, holds(u.springs) - springsBefore);
  }
  /** The drum takes up the work of the brake, W, and gives heat off to the air, more of it the faster the wheel moves through it. */
  private cool(u: Unit, dt: number, work: number): void {
    const { still, moving } = u.line.cooling;
    u.heat += ((work - (still + moving * Math.abs(u.wheel.vx)) * (u.heat - this.n.heat.air)) * dt) / u.line.heat;
  }
}
