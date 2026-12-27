/**
 * A big turbocharged diesel: plenty of torque at low revs, but only once the turbocharger has caught up, a governor that holds it
 * at idle and stops it at the top, and an engine brake, which makes it work as an air compressor that is driven by the wheels.
 */
import { clamp, damp } from '../../core/math';
import { RPM, shareOf, table } from './Engine';

export interface DieselNumbers {
  /** Torque with the pedal on the floor and the turbocharger at work: [rpm, N m]. */
  torque: [number, number][];
  /** Torque it takes to turn it without fuel: [rpm, N m]. */
  drag: [number, number][];
  /** What the engine brake adds to that on its highest step: [rpm, N m]. */
  brake: [number, number][];
  /** Its steps as shares of that, from the lowest to the highest. */
  steps: number[];
  /** Seconds until it has built up, and the engine speed below which it lets go so that the engine does not stall. */
  brakeLag: number;
  brakeFrom: number;
  inertia: number;
  idleRpm: number;
  /** The governor takes fuel away from here on, and all of it at `limitRpm`. */
  redline: number;
  limitRpm: number;
  /** Half-life of its answer to the pedal, seconds. */
  response: number;
  /**
   * Without the turbocharger it gives only this share of its torque. The rest follows as the turbocharger spins up: [rpm, share per
   * second], and is lost again by so much per second when the foot comes off.
   */
  boost: { atOnce: number; builds: [number, number][]; falls: number };
}

/** From this share of full torque on, it burns enough to overcome its own drag. */
const FUELLED = 0.06;
/** The governor holds it at idle with up to this share of its full torque, and gives all of that when it is slower by so many rpm. */
const IDLE = { most: 0.5, band: 90 };
/** When a gear change asks for another speed, it gets there with this half-life, seconds, and this share of the full torque. */
const MATCH = { half: 0.05, most: 0.6 };

export class Diesel {
  /** Turning speed, rad/s. */
  spin: number;
  /** The speed that a gear change asks for, rpm; null when the driver's foot decides. */
  aim: number | null = null;
  /** How hard the engine brake pulls, 0 to 1. */
  retarding = 0;
  /** 0 to 1: how much fuel it gets, what the turbocharger allows, and what the electronics leave of it. */
  private fuel = 0;
  private boost = 0;
  private allowed = 1;

  constructor(readonly n: DieselNumbers) {
    this.spin = n.idleRpm / RPM;
  }

  get rpm(): number {
    return this.spin * RPM;
  }

  reset(rpm = this.n.idleRpm): void {
    this.spin = Math.max(rpm, this.n.idleRpm) / RPM;
    this.fuel = this.boost = this.retarding = 0;
    this.allowed = 1;
    this.aim = null;
  }

  /** Once per tick. `wanted` is the pedal, 0 to 1; `allowed` below 1 is traction control holding it back; `brake` is the engine brake, 0 to 1. */
  breathe(dt: number, wanted: number, allowed: number, brake: number): void {
    const { n, rpm } = this;
    this.fuel += (wanted - this.fuel) * damp(n.response, dt);
    if (this.fuel < 0.005) this.fuel = 0;
    this.allowed = allowed;
    // exhaust drives the turbocharger: there is little of it at low revs, and when the governor holds back the fuel
    this.boost += clamp(this.fuel * this.governor - this.boost, -n.boost.falls * dt, table(n.boost.builds, rpm) * dt);
    const on = this.fuel === 0 && this.aim === null && rpm > n.brakeFrom ? brake : 0;
    this.retarding += clamp(on - this.retarding, -dt / 0.1, dt / n.brakeLag);
  }

  /** How hard the turbocharger blows, as a share of its best, 0 to 1. While a gear is changed there is no exhaust to drive it. */
  get blowing(): number {
    return this.aim === null ? this.boost * this.allowed : 0;
  }

  /** Share of the fuel that the governor lets through: none above the highest speed. */
  private get governor(): number {
    const { limitRpm, redline } = this.n;
    return clamp((limitRpm - this.rpm) / (limitRpm - redline), 0, 1);
  }

  /** Torque at the crankshaft right now, N m. Negative when it holds the truck back. */
  get torque(): number {
    const { n, rpm } = this;
    const drag = table(n.drag, rpm);
    const full = table(n.torque, rpm);
    if (this.aim !== null) return clamp(((this.aim - rpm) / RPM) * (n.inertia * Math.LN2 / MATCH.half), -drag - MATCH.most * table(n.brake, rpm), MATCH.most * full);
    const idle = IDLE.most * clamp((n.idleRpm + 0.1 * IDLE.band - rpm) / IDLE.band, 0, 1);
    const air = n.boost.atOnce + (1 - n.boost.atOnce) * this.boost;
    const burning = Math.max(Math.min(this.fuel, air) * this.governor * this.allowed, idle);
    return full * burning - drag * Math.max(0, 1 - burning / FUELLED) - table(n.brake, rpm) * this.retarding;
  }

  /** What holds the wheels back at this speed with the foot off and the engine brake at this share of its power, N m. */
  holds(rpm: number, brake: number): number {
    return table(this.n.drag, rpm) + (rpm > this.n.brakeFrom ? brake * table(this.n.brake, rpm) : 0);
  }

  /** Most it could give at this speed, N m. */
  most(rpm: number): number {
    return table(this.n.torque, rpm);
  }

  /** How hard it works, for its sound: as in Engine.ts, and without the engine brake, which is `retarding`. */
  get load(): number {
    const { n, rpm } = this;
    return shareOf(this.torque + table(n.brake, rpm) * this.retarding, table(n.torque, rpm), table(n.drag, rpm));
  }
}
