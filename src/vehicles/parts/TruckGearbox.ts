/**
 * The 10-speed gearbox of a truck, with its clutch.
 *
 * There is no torque converter. While a gear is in, engine and wheels turn together. For the next one the pull is taken off, the
 * gear comes out, the engine is brought to the speed that the new gear needs, and only then does that go in. This takes about a
 * second, half of it without any pull and without the engine brake, and that matters on a hill.
 *
 * By hand or automatic is only a question of who picks the gear. The clutch and the engine speed are looked after either way.
 */
import { clamp, damp, lerp } from '../../core/math';
import type { Chassis } from './Chassis';
import { Differential } from './Differential';
import type { Diesel } from './Diesel';
import { RPM, table } from './Engine';
import type { Selector } from './Feet';
import type { Wheel } from './Wheel';

/** Points of [how far the pedal is down, 0 to 1, engine speed in rpm]. */
type ByPedal = [number, number][];

export interface TruckGearboxNumbers {
  /** Turns of the engine for one turn of the wheels, before the final drive: 1st gear to last, and reverse. */
  ratios: number[];
  reverse: number;
  finalDrive: number;
  /** Share of the torque that arrives at the wheels. */
  efficiency: number;
  /** Of the clutch plates and gears, at the engine side, kg m^2. */
  inertia: number;
  clutch: {
    /** Most it can hold, N m, and how much for every rad/s of slip once it is closed. */
    most: number; perRadian: number;
    /** Pulling away it slips so that the engine stays at this speed: with the foot off, and with the pedal on the floor, rpm. */
    bites: [number, number];
    /** With the foot off it pulls gently, with no more than this, N m. */
    creep: number;
    /** Below this engine speed it opens, so that the engine does not stall, rpm. */
    opens: number;
  };
  /** Seconds for taking the pull off, at least without a gear, and for bringing the pull back. */
  change: { off: number; out: number; on: number };
  /**
   * It pulls away in the highest gear, up to `highest`, in which the clutch gets no hotter than by `heat` joules until it has closed,
   * and in which this share of the torque speeds the truck up by `gain`, m/s^2.
   */
  start: { highest: number; heat: number; share: number; gain: number };
  /** The automatic goes up a gear above this engine speed, and down below that one. While a hill pushes, it goes up only above `upDownhill` rpm. */
  up: ByPedal;
  upDownhill: number;
  down: ByPedal;
  /** Going down, it takes the lowest gear in which the engine turns no faster than this; and this with the engine brake at work, rpm. */
  downTo: ByPedal;
  brakingTo: number;
  /**
   * With the engine brake at work it goes down a gear below this engine speed, rpm, when the driver brakes as well. On a hill it keeps
   * about the speed at which the driver let go of the pedals, or at which the hill began: it takes the highest gear in which the engine
   * brake holds the truck at no more than this many times that speed.
   */
  brakingFrom: number;
  brakingOver: number;
  /**
   * After a change up the engine must turn at least this fast, rpm, or, if it was at its highest speed before, this fast; and it must hold the
   * speed with this share of its torque.
   */
  least: number;
  leastAtTop: number;
  spare: number;
  /** Seconds it keeps a gear, unless the engine would run too slow or too fast. */
  keep: number;
  /** No gear up while the truck pulls sideways this hard, m/s^2. */
  bend: number;
  /** By hand: it goes down by itself below this engine speed, rpm. */
  lowestRpm: number;
  /** Pushed by the truck downhill, the engine may turn this fast. Then it goes up a gear to save the engine, by hand too, rpm. */
  highestRpm: number;
}

/** What the gearbox has to know about the truck and its driver. */
export interface Demand {
  /** Forwards, m/s. */
  speed: number;
  /** 0 to 1. */
  pedal: number;
  brake: number;
  /** How hard the engine brake is asked to work, 0 to 1, and whether that is the driver's switch. Auto-drive governs it all the time. */
  retarder: number;
  switched: boolean;
  /** Force that it takes to keep this speed on this hill, N, and the mass of the whole rig, kg. */
  resistance: number;
  mass: number;
  /** Sideways pull, m/s^2. */
  turning: number;
}

/** A gear goes in when the engine is this close to the right speed, rpm. It does not wait longer than this, seconds. */
const MATCHED = 40;
/** On its way to the speed for the next gear the engine is this far behind, seconds. On a steep hill that speed falls quickly while no gear is in. */
const FOLLOWS = 0.072;
const PATIENCE = 1.6;
/** While the clutch slips it holds the engine at its speed with this much torque for every rad/s, and slows it down with no more than that, N m. */
const BITE = 60;
const SLOWS = 500;
/** Slower than this the truck stands and any gear can be put in, m/s. */
const STANDING = 0.3;
/** While the truck gains speed this fast, m/s^2, the automatic stays in the gear it has. */
const GAINING = 0.12;
/** A hill pushes when it would make the truck faster by more than this, m/s^2, with no gear in. */
const PUSHES = 0.1;
/** The hill is stronger than the engine brake when the truck gains speed faster than this, m/s^2; and weaker when it is this much slower, m/s. */
const PULLED = 0.02;
const DRAGGED = 1;
/** It goes up a gear for that only if the engine then turns this much faster than where it would go down again, rpm. Or it would never rest. */
const ROOM = 50;
/** Where no hill pushes, the engine brake is there to slow down: the speed to keep moves half way to the present one in so many seconds. */
const FORGETS = 1.5;

export class TruckGearbox {
  selector: Selector = 'P';
  /** The driver picks the gears. */
  manual = false;
  /** The forward gear that is in, or on its way in, from 1. */
  gear = 1;
  /** Share of its torque that the engine may give while a gear is changed, 0 to 1. */
  pull = 1;
  private phase: 'in' | 'easing' | 'out' = 'in';
  /** Turns of the engine side for one turn of the driven wheels, forwards positive. 0 while no gear is in. */
  private ratio = 0;
  /** Seconds in this phase, and since the last gear went in. */
  private clock = 0;
  private since = 0;
  private slipping = true;
  /** How fast the truck gains speed, m/s^2, smoothed over a moment, and its speed one tick ago. */
  private gaining = 0;
  private before = 0;
  /** The speed that the engine brake is there to keep on a hill, m/s: the one at which a pedal was last used or at which the hill began. */
  private wish = 0;

  private readonly axles: Differential;

  constructor(readonly n: TruckGearboxNumbers, private readonly engine: Diesel, private readonly wheels: Wheel[]) {
    this.axles = new Differential(wheels);
  }

  get shifting(): boolean {
    return this.phase !== 'in';
  }

  /** The clutch is closed and a gear is in: the engine brake can only work then. */
  get closed(): boolean {
    return this.ratio !== 0 && !this.slipping;
  }

  private get target(): number {
    const { ratios, reverse, finalDrive } = this.n;
    return this.selector === 'D' ? ratios[this.gear - 1]! * finalDrive : this.selector === 'R' ? -reverse * finalDrive : 0;
  }

  /** Engine speed in a gear at a road speed, rpm. */
  rpmIn(gear: number, speed: number): number {
    const { spec } = this.wheels[0]!;
    return (Math.abs(speed) / (spec.radius * 0.985)) * this.n.ratios[gear - 1]! * this.n.finalDrive * RPM;
  }

  reset(selector: Selector, speed: number): void {
    this.selector = selector;
    this.wish = this.before = speed;
    this.gaining = 0;
    this.gear = 1;
    while (this.gear < this.n.ratios.length && this.rpmIn(this.gear, speed) > table(this.n.up, 0.3)) this.gear++;
    this.settle();
    this.slipping = this.rpmIn(this.gear, speed) < this.n.clutch.opens;
    this.engine.reset(selector === 'D' ? this.rpmIn(this.gear, speed) : undefined);
  }

  /** By hand, straight into a gear at a road speed. For tests, which start on the move. */
  engage(gear: number, speed: number): void {
    this.manual = true;
    this.selector = 'D';
    this.gear = gear;
    this.settle();
    this.slipping = false;
    this.engine.reset(this.rpmIn(gear, speed));
  }

  /** The gear that is wanted is in, at once. */
  private settle(): void {
    this.phase = 'in';
    this.ratio = this.target;
    this.pull = 1;
    this.clock = this.since = 0;
    this.engine.aim = null;
  }

  /** P, R, N or D. The truck has to stand. */
  select(selector: Selector): void {
    if (selector === this.selector) return;
    this.selector = selector;
    this.gear = 1;
    this.settle();
    this.slipping = true;
  }

  /** One gear up (+1) or down (-1) by hand. If there is none, or if the engine could not turn like that, it stays in its gear and says why. */
  shift(step: 1 | -1, speed: number): 'no such gear' | 'too fast' | 'too slow' | null {
    const next = this.gear + step;
    if (this.selector !== 'D' || next < 1 || next > this.n.ratios.length) return 'no such gear';
    const rpm = this.rpmIn(next, speed);
    if (step < 0 && rpm > this.n.highestRpm) return 'too fast';
    if (step > 0 && rpm < this.n.lowestRpm && Math.abs(speed) > STANDING) return 'too slow';
    this.change(next, speed);
    return null;
  }

  private change(gear: number, speed: number): void {
    this.gear = gear;
    if (Math.abs(speed) < STANDING) this.settle();
    else if (this.phase === 'in') {
      this.phase = 'easing';
      this.clock = 0;
    }
  }

  /** Once per tick: carries on with a change of gear, or thinks about the next one. */
  think(dt: number, now: Demand): void {
    const { n, engine } = this;
    this.clock += dt;
    this.gaining += ((now.speed - this.before) / dt - this.gaining) * damp(0.15, dt);
    this.before = now.speed;
    if (now.pedal > 0.02 || now.brake > 0.02) this.wish = now.speed;
    else if (now.resistance > 0) this.wish += (now.speed - this.wish) * damp(FORGETS, dt);
    if (this.phase === 'easing') {
      this.pull = Math.max(0, this.pull - dt / n.change.off);
      if (this.pull > 0) return;
      this.phase = 'out';
      this.ratio = this.clock = 0;
    }
    if (this.phase === 'out') {
      const rpm = this.rpmIn(this.gear, now.speed);
      engine.aim = Math.max(this.rpmIn(this.gear, now.speed + this.gaining * FOLLOWS), engine.n.idleRpm);
      const matched = Math.abs(engine.rpm - rpm) < MATCHED;
      if (this.clock < n.change.out || (!matched && this.clock < PATIENCE)) return;
      this.phase = 'in';
      this.ratio = this.target;
      engine.aim = null;
      this.since = 0;
      this.slipping = rpm < n.clutch.opens;
    }
    this.since += dt;
    this.pull = Math.min(1, this.pull + dt / n.change.on);
    if (this.selector !== 'D') return;
    const standing = Math.abs(now.speed) < STANDING;
    const gear = this.manual ? (standing ? this.gear : this.byHand(now)) : standing ? this.first(now) : this.best(now);
    if (gear !== this.gear) this.change(gear, now.speed);
  }

  /** The gear to pull away in. */
  private first({ mass, resistance }: Demand): number {
    const { start, clutch } = this.n;
    const torque = start.share * this.engine.most(clutch.bites[1]);
    const hill = Math.max(0, resistance);
    const fits = (gear: number) => {
      const spare = this.force(gear, torque) - hill;
      if (spare < mass * start.gain) return false;
      // while it slips, a clutch turns as much work into heat as goes into speed; on a hill it slips for longer
      const speed = clutch.bites[1] / this.rpmIn(gear, 1);
      return ((mass * speed ** 2) / 2) * (1 + hill / spare) < start.heat;
    };
    let gear = start.highest;
    while (gear > 1 && !fits(gear)) gear--;
    return gear;
  }

  /** Pull at the wheels in a gear for a torque of the engine, N. */
  private force(gear: number, torque: number): number {
    const { ratios, finalDrive, efficiency } = this.n;
    return (torque * ratios[gear - 1]! * finalDrive * efficiency) / this.wheels[0]!.spec.radius;
  }

  /** The driver picks the gears, but the engine must not stall, nor turn so fast that it breaks: then it takes one that suits the speed. */
  private byHand(now: Demand): number {
    const { gear, n } = this;
    if (this.slipping && now.pedal > 0.02 && gear <= n.start.highest) return gear; // still pulling away in the gear that was picked
    const rpm = this.rpmIn(gear, now.speed);
    if (gear > 1 && rpm < n.lowestRpm) return this.lower(now, table(n.downTo, 0));
    return gear < n.ratios.length && now.speed > 0 && rpm > n.highestRpm ? gear + 1 : gear;
  }

  /** The lowest gear in which the engine turns no faster than `rpm`, but at least one lower than now. */
  private lower({ speed }: Demand, rpm: number): number {
    let gear = this.gear - 1;
    while (gear > 1 && this.rpmIn(gear - 1, speed) < rpm) gear--;
    return gear;
  }

  /** What the automatic thinks is best. */
  private best(now: Demand): number {
    const { n, gear } = this;
    const { speed, pedal, brake, retarder, turning } = now;
    const rpm = this.rpmIn(gear, speed);
    const slowing = retarder > 0 && pedal < 0.02;
    if (this.slipping && pedal > 0.02) return gear; // it is still pulling away
    // down: the engine is about to labour, or it has to hold the truck back harder
    const dragged = speed < this.wish - DRAGGED;
    const harder = slowing && (brake > 0.02 || (now.resistance < 0 && this.gaining > PULLED && !dragged && !this.holds(gear, now)));
    const tooSlow = harder ? n.brakingFrom : table(n.down, pedal);
    if (gear > 1 && rpm < tooSlow && (rpm < n.lowestRpm || (this.since > n.keep && !(pedal > 0.02 && this.gaining > GAINING)))) {
      const next = this.lower(now, harder ? n.brakingTo : table(n.downTo, pedal));
      if (this.rpmIn(next, speed) < (harder ? n.brakingTo : this.engine.n.redline)) return next;
    }
    // up: the engine turns faster than it has to, and the next gear can keep the speed up
    if (gear === n.ratios.length) return gear;
    if (rpm > (pedal > 0.02 ? this.engine.n.redline : n.highestRpm) && speed > 0) return gear + 1;
    if (brake > 0.02 || this.since < n.keep || Math.abs(turning) > n.bend) return gear;
    if (slowing) return now.switched && now.resistance < 0 && dragged && this.rpmIn(gear + 1, speed) > tooSlow + ROOM && this.holds(gear + 1, now) ? gear + 1 : gear;
    if (rpm < (now.resistance < -PUSHES * now.mass ? n.upDownhill : table(n.up, pedal))) return gear;
    // asked is the engine itself: pulling hard, the wheels slip a little and turn faster than the truck moves
    return this.carries(gear + 1, now, this.engine.rpm > this.engine.n.redline ? n.leastAtTop : n.least) ? gear + 1 : gear;
  }

  /** Would the truck keep its speed in that gear, after what it loses while the gear is changed, with the engine turning at `least` so fast, rpm? */
  private carries(gear: number, { speed, resistance, mass }: Demand, least: number): boolean {
    const { change, spare } = this.n;
    const after = speed - (Math.max(0, resistance) / mass) * (change.off + change.out + change.on);
    const rpm = this.rpmIn(gear, after);
    return rpm > least && this.force(gear, spare * this.engine.most(rpm)) > resistance;
  }

  /** Would the engine brake hold the truck on this hill in that gear, near the speed that it is there to keep? */
  private holds(gear: number, { resistance, retarder }: Demand): boolean {
    const { efficiency, highestRpm, brakingOver } = this.n;
    const rpm = this.rpmIn(gear, this.wish * brakingOver);
    return rpm < highestRpm && this.force(gear, this.engine.holds(rpm, retarder)) / efficiency ** 2 > -resistance;
  }

  /** One small step: engine, clutch, gears and driven wheels pull on one another. `pedal` is 0 to 1, `drives` false with the brake on. */
  turn(h: number, chassis: Chassis, pedal: number, drives: boolean): void {
    const { n, engine, axles, ratio } = this;
    axles.feel(h, chassis);
    const own = axles.own(n.inertia, ratio);
    const shaft = axles.mean * ratio;

    let clutch = 0;
    if (ratio) {
      // with a foot on the brake it opens before the idling engine would push against that
      const slow = shaft * RPM < (drives ? n.clutch.opens : engine.n.idleRpm + 30);
      this.slipping ||= slow;
      let most = n.clutch.most;
      if (this.slipping) {
        const { bites, creep } = n.clutch;
        const hold = lerp(bites[0], bites[1], pedal) / RPM;
        most = drives || !slow ? clamp(engine.torque + Math.min(BITE * (engine.spin - hold), SLOWS), 0, pedal > 0.02 ? most : creep) : 0;
      }
      const yields = 1 / engine.n.inertia + axles.yields(ratio, own);
      const together = (n.clutch.perRadian * (engine.spin - shaft)) / (1 + n.clutch.perRadian * h * yields); // what it takes to turn as one
      clutch = clamp(together, -most, most);
      if (!slow && clutch === together) this.slipping = false;
    }
    engine.spin = Math.max(engine.spin + (h * (engine.torque - clutch)) / engine.n.inertia, 30);

    axles.turn(h, chassis, clutch * ratio * (clutch > 0 ? n.efficiency : 1 / n.efficiency), own);
  }
}
