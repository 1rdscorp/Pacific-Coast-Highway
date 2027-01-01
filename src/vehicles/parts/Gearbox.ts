/**
 * Automatic gearbox: a torque converter with a lock-up clutch, a row of gears, and the brain that picks one.
 *
 * Everything about shifting rests on one question: how fast would the engine turn in each gear at this road speed? The
 * further the driver's foot goes down, the higher the engine is allowed to rev before the next gear up. Shifted by hand, the
 * gearbox only steps in to protect the engine.
 */
import { clamp, damp, lerp, smoothstep } from '../../core/math';
import type { Chassis } from './Chassis';
import { Differential } from './Differential';
import type { FinalDrive } from './Driveline';
import { RPM, table, type Engine } from './Engine';
import type { Selector } from './Feet';
import type { Wheel } from './Wheel';

export interface GearboxNumbers {
  /** Turns of the engine for one turn of the wheels, before the final drive: 1st gear to last, and reverse. */
  ratios: number[];
  reverse: number;
  finalDrive: number;
  /** Share of the torque that arrives. */
  efficiency: number;
  /** Of the turbine and gears, at the engine side, kg m^2. */
  inertia: number;
  converter: {
    /** Torque it takes from the engine with the car held still: this times engine speed squared, N m / (rad/s)^2. */
    capacity: number;
    /** By output speed over input speed: [that ratio, share of the capacity], and [that ratio, torque out over torque in]. */
    grip: [number, number][];
    gain: [number, number][];
  };
  lockUp: { fromGear: number; aboveRpm: number; torque: number; perRadian: number; seconds: number };
  /** [how far the pedal is down (0 to 1), engine speed for the next gear up]. */
  shiftUp: [number, number][];
  /** Gears that it goes up in one go, at most. */
  skips: number;
  /** Shifts down once the lower gear would turn the engine slower than this share of the speed above. */
  shiftDown: number;
  /** Seconds a gear change takes, unhurried and quick. */
  shiftTime: { gentle: number; quick: number };
  /** After a change up the torque that gets through grows by no more than this, N m per second. */
  takesUp: number;
  /**
   * After the foot comes off, it goes on as if nothing had happened for a while: [engine speed, seconds]. Then it forgets how hard
   * the car was driven with this half-life, seconds.
   */
  memory: { hold: [number, number][]; fade: number };
  /** Braking downhill makes it hold gears as if the pedal were this far down, for engine braking. */
  descent: number;
  /**
   * Seconds that the foot has to ask for a lower gear until it gets it, how much longer while it is still going down, and for which a
   * gear is kept after shifting down and up. In that time it changes down only if the foot goes `further` down, and up only at
   * `higher` times the usual engine speed.
   */
  keep: { beforeDown: number; pressing: number; afterDown: number; afterUp: number; further: number; higher: number };
  /** No gear up while the car pulls sideways this hard, m/s^2. */
  bend: number;
  /** It shifts up only if the engine could then hold the speed with this share of its torque. */
  spare: number;
  /** By hand: no gear is engaged that would turn the engine faster than the red line, and it goes down by itself below this. */
  lowestRpm: number;
  /** After a change by hand in automatic it takes over again when it has been left alone for this long, foot on the pedal, seconds. */
  handBack: number;
}

/** Down a hill steeper than this, rise per metre, nobody in the low range wants the next gear up. */
const STEEP = -0.06;

export class Gearbox {
  selector: Selector = 'P';
  /** Shifted by hand. */
  manual = false;
  /** Hill descent control holds the vehicle, so the engine need not. */
  easy = false;
  /** Seconds until it takes over again. Infinity: not before the driver says so. */
  private left = Infinity;
  /** Forward gear, from 1. */
  gear = 1;
  /** 0 to 1: how far the lock-up clutch has closed. */
  private lock = 0;
  /** Ratio at the start of a gear change, how far the change has got, and how long it takes. */
  private before = 0;
  private progress = 1;
  private seconds = 0.3;
  /** It is changing up, or has just done so. */
  private up = false;
  /** It has changed down with the foot on the pedal, and the engine is still revving up to the lower gear. */
  private catching = false;
  /** Torque that went into the gears in the last small step, N m. */
  private carried = 0;
  /** How hard the car is being driven, as the gearbox remembers it, 0 to 1. */
  private mood = 0;
  /** Seconds since the foot came off, and for which it has been asking for a lower gear. */
  private eased = 0;
  private asking = 0;
  /** How far down the foot was when it last got a lower gear. */
  private asked = 0;
  private restUntil = 0;
  private clock = 0;

  private readonly axle: FinalDrive;

  constructor(readonly n: GearboxNumbers, private readonly engine: Engine, private readonly wheels: Wheel[], behind?: FinalDrive) {
    this.axle = behind ?? new Differential(wheels);
  }

  get shifting(): boolean {
    return this.progress < 1;
  }

  /** From now on it is shifted by hand: for good, or only until it has been left alone for a while. */
  byHand(forGood: boolean): void {
    this.manual = true;
    this.left = forGood ? Infinity : this.n.handBack;
  }

  /** Shifted by hand, but not for good. */
  get lent(): boolean {
    return this.manual && this.left < Infinity;
  }

  /** Turns of the engine side for one turn of the driven wheels, forwards positive. 0 without a gear. */
  get ratio(): number {
    return lerp(this.before, this.target, smoothstep(0, 1, this.progress));
  }

  /** The low range of a 4x4 is in. */
  private get low(): boolean {
    return this.axle.reduction > 1;
  }

  /** Of the axles, and of the transfer case if there is one. */
  private get finalDrive(): number {
    return this.n.finalDrive * this.axle.reduction;
  }

  private get target(): number {
    const { ratios, reverse } = this.n;
    const { finalDrive } = this;
    return this.selector === 'D' ? ratios[this.gear - 1]! * finalDrive : this.selector === 'R' ? -reverse * finalDrive : 0;
  }

  /** Engine speed in a gear at a road speed, once everything has settled, rpm. */
  rpmIn(gear: number, speed: number): number {
    const { spec } = this.wheels[0]!;
    return (Math.abs(speed) / (spec.radius * 0.98)) * this.n.ratios[gear - 1]! * this.finalDrive * RPM;
  }

  /** Engine speed at which it changes up with the foot this far down, rpm. Never so high that the limiter would get in the way. */
  private changeAt(foot: number): number {
    return Math.min(table(this.n.shiftUp, foot), 0.97 * this.engine.n.limitRpm);
  }

  reset(selector: Selector, speed: number): void {
    this.selector = selector;
    this.mood = this.eased = this.asking = this.asked = this.carried = 0;
    this.up = this.catching = false;
    if (this.lent) this.manual = false;
    this.gear = 1;
    while (this.gear < this.n.ratios.length && this.rpmIn(this.gear, speed) > this.changeAt(0)) this.gear++;
    this.before = this.target;
    this.progress = 1;
    this.lock = 0;
    this.engine.reset(selector === 'D' ? this.rpmIn(this.gear, speed) : undefined);
  }

  /** P, R, N or D. */
  select(selector: Selector): void {
    if (selector === this.selector) return;
    this.selector = selector;
    if (this.lent) this.manual = false;
    this.gear = 1;
    this.begin(0, this.n.shiftTime.gentle, false);
  }

  /** One gear up (+1) or down (-1) by hand. If there is none, or if the engine could not turn like that, it stays in its gear and says why. */
  shift(step: 1 | -1, speed: number): 'no such gear' | 'too fast' | 'too slow' | null {
    const next = this.gear + step;
    if (this.selector !== 'D' || next < 1 || next > this.n.ratios.length) return 'no such gear';
    const rpm = this.rpmIn(next, speed);
    if (step < 0 && rpm > this.engine.n.redline) return 'too fast';
    if (step > 0 && rpm < this.n.lowestRpm) return 'too slow';
    this.change(next, this.n.shiftTime.quick);
    return null;
  }

  private change(gear: number, seconds: number): void {
    const up = gear > this.gear;
    const from = this.ratio;
    this.gear = gear;
    this.begin(from, seconds, up);
  }

  private begin(from: number, seconds: number, up: boolean): void {
    this.before = from;
    this.progress = 0;
    this.seconds = seconds;
    this.up = up;
    this.catching = !up;
    if (!up) this.lock = 0;
  }

  /**
   * Once per tick: finishes gear changes and picks the next gear. `pedal` and `brake` are 0 to 1, `grade` is the slope ahead
   * (rise per metre), `turning` the sideways pull in m/s^2, `gaining` the force that makes the car faster, N.
   */
  think(dt: number, speed: number, pedal: number, brake: number, grade: number, turning: number, gaining: number): void {
    const { n, engine } = this;
    this.clock += dt;
    if (this.progress < 1) {
      this.progress = Math.min(1, this.progress + dt / this.seconds);
      if (this.progress === 1) this.before = this.target;
    }
    const wanted = Math.max(pedal, brake > 0.05 && grade < -0.025 ? n.descent : 0);
    const holding = grade < -0.02 && pedal < 0.05 && this.mood <= n.descent; // still on the way down
    const turbine = this.rpmIn(this.gear, speed);
    this.eased = wanted < this.mood && !holding ? this.eased + dt : 0;
    if (wanted >= this.mood) this.mood += (wanted - this.mood) * damp(0.05, dt);
    else if (this.eased > table(n.memory.hold, turbine)) this.mood += (wanted - this.mood) * damp(n.memory.fade, dt);

    const closed = this.selector === 'D' && speed > 0 && (this.up || !this.shifting) && this.gear >= n.lockUp.fromGear && turbine > n.lockUp.aboveRpm;
    this.lock = clamp(this.lock + (closed ? dt : -3 * dt) / n.lockUp.seconds, 0, 1);

    if (this.selector !== 'D' || this.shifting) return;
    if (pedal > 0.05) this.left -= dt; // with the foot off, the driver may be using the gear to hold the car back
    if (this.lent && (this.left <= 0 || speed < 1 || (pedal > 0.05 && engine.rpm >= this.changeAt(1)))) this.manual = false; // nor is the engine left howling
    if (this.manual) {
      if (this.gear > 1 && turbine < n.lowestRpm) this.change(this.gear - 1, n.shiftTime.gentle);
      return;
    }
    // down is what the foot asks for now, up also takes into account what it did before
    const foot = holding ? this.mood : Math.min(wanted, this.mood);
    let gear = this.gear;
    while (gear > 1 && this.rpmIn(gear - 1, speed) < this.changeAt(foot) * n.shiftDown) gear--;
    // soon after a change it only goes down if the foot has gone further down too, or if the engine would stall
    const ready = this.clock >= this.restUntil || foot >= this.asked + n.keep.further || turbine <= n.lowestRpm;
    this.asking = gear < this.gear && ready ? this.asking + dt : 0;
    const pace = lerp(n.shiftTime.gentle, n.shiftTime.quick, this.mood);
    if (gear < this.gear) {
      // wait until the foot has settled, but not for long, so that it goes to the right gear at once instead of one by one
      if (!ready || this.asking < n.keep.beforeDown + (wanted - this.mood > 0.03 ? n.keep.pressing : 0)) return;
      this.change(gear, pace);
      this.asked = foot;
      this.restUntil = this.clock + (pedal > 0.05 ? n.keep.afterDown : n.keep.afterUp);
    } else if (gear < n.ratios.length && brake < 0.05) {
      if (engine.rpm < this.changeAt(1)) { // or else it has to change up, whatever speaks against it
        const coasts = this.low && !this.easy && pedal < 0.05 && grade < STEEP; // the engine is to hold it back then, and nothing else
        const limit = coasts ? Infinity : this.changeAt(this.mood) * (this.clock < this.restUntil ? n.keep.higher : 1);
        if (turbine < limit || Math.abs(turning) > n.bend) return;
      }
      if (!this.carries(gear + 1, speed, gaining)) return;
      // once the foot is off, it skips the gears in between
      do gear++;
      while (gear < n.ratios.length && gear - this.gear < n.skips && this.rpmIn(gear, speed) > this.changeAt(foot) && this.carries(gear + 1, speed, gaining));
      this.change(gear, pace);
      this.asked = 0;
      this.restUntil = this.clock + n.keep.afterUp;
    }
  }

  /** Would the car keep its speed in that gear, up this hill, with something to spare? If not, it would only have to shift down again. */
  private carries(gear: number, speed: number, gaining: number): boolean {
    const { engine, n } = this;
    if (engine.rpm > this.changeAt(1)) return true;
    const { radius } = this.wheels[0]!.spec;
    const holding = engine.torque - (gaining * radius) / (this.target * n.efficiency); // the rest makes the car faster
    return holding * (n.ratios[this.gear - 1]! / n.ratios[gear - 1]!) < n.spare * engine.most(this.rpmIn(gear, speed));
  }

  /** One small step: the engine, the converter, the gears and the driven wheels all pull on one another. */
  turn(h: number, chassis: Chassis): void {
    const { n, engine, axle } = this;
    const { converter, lockUp } = n;
    const ratio = this.ratio;
    axle.feel(h, chassis);
    const own = axle.own(n.inertia, ratio);
    const turbine = ratio ? axle.mean * ratio : engine.spin;

    // the converter: two fans in oil. It lets the engine idle in gear, and multiplies its torque when pulling away
    const fast = Math.max(engine.spin, turbine, 1); // turned backwards by the wheels, the turbine only stirs the oil
    const slip = clamp(turbine / Math.max(engine.spin, 1), 0, 1);
    // With the foot on the pedal, the engine revs up to a lower gear by itself and the clutches wait for it. With the foot off, the
    // wheels have to pull it along, which slows the car.
    if (this.catching && ((turbine <= engine.spin && !this.shifting) || engine.torque <= 0)) this.catching = false;
    // When the wheels pull the engine along, it is brought up to speed gently: with three times what it takes to turn it, by oil and
    // clutch together.
    const gently = 3 * table(engine.n.drag, engine.rpm);
    const pump = ratio === 0 || (this.catching && turbine > engine.spin) ? 0 : turbine <= engine.spin
      ? converter.capacity * table(converter.grip, slip) * fast * fast
      : -Math.min(gently, converter.capacity * table(converter.grip, clamp(engine.spin / fast, 0, 1)) * fast * fast);
    const oil = pump > 0 ? pump * table(converter.gain, slip) : pump;

    // the lock-up clutch: ties the two together with a little slip. Solved for the end of the step, so it cannot chatter
    let clutch = 0;
    if (this.lock > 0 && ratio && !this.catching) {
      const yields = 1 / engine.n.inertia + axle.yields(ratio, own);
      const apart = engine.spin - turbine;
      const most = lockUp.torque * this.lock;
      clutch = clamp((lockUp.perRadian * apart) / (1 + lockUp.perRadian * h * yields), -Math.min(most, gently + Math.min(pump, 0)), most);
    }
    engine.spin = Math.max(engine.spin + (h * (engine.torque - pump - clutch)) / engine.n.inertia, 30);

    // A change up slows the engine down, and its flywheel would shove the car. In a real gearbox the clutches of the two gears slip
    // meanwhile and turn that into heat: no more gets through than before the change, and afterwards it builds up again.
    const all = oil + clutch;
    const most = this.up ? Math.max(this.carried, 0) + (this.shifting ? 0 : h * n.takesUp) : Infinity;
    const through = Math.min(all, most);
    if (!this.shifting && all <= most) this.up = false;
    this.carried = through;
    axle.turn(h, chassis, through * ratio * (through > 0 ? n.efficiency : 1 / n.efficiency), own);
  }
}
