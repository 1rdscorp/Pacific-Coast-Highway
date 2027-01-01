/**
 * Hill descent control: it goes down a steep hill with the feet off the pedals, as slowly as the driver likes.
 *
 * Switched on in the low range it keeps the speed that the vehicle has when both pedals are let go. Who wants to go faster touches the throttle, who wants to go slower the brake, and lets go again.
 * Mostly it brakes; where the low gears alone would be slower than that, it gives a little gas, but only downhill: on the level the vehicle creeps as it does without it. Where the wheels begin to
 * slide it gives way, because a wheel that is locked neither holds nor steers.
 */
import { PHYSICS } from '../../config/physics';
import { clamp } from '../../core/math';
import type { OffroadDash } from '../Vehicle';

export interface DescentNumbers {
  /** Above this speed it waits until the driver is slower again, m/s. */
  pauses: number;
}

const { slowest, fastest, gain, builds, most, helps, slows, slides, eases, holds } = PHYSICS.offroad.descent;
const MPH = 0.44704;
/** Less than this is a foot that only rests on the pedal. */
const TOUCH = 0.02;

export class HillDescent {
  on = false;
  /** How far it has the brakes down, as the brake pedal counts, 0 to 1. And the pace that it asks of the engine, m/s, where the gears alone would hold the vehicle back too much: 0 for none. */
  brake = 0;
  pace = 0;
  /** The speed that it keeps, m/s, and the one that it is at on the way there. */
  private keeps: number = slowest;
  private goal: number = slowest;
  private sum = 0;
  /** A foot was on a pedal in the last tick. */
  private driven = false;

  constructor(private readonly n: DescentNumbers, private readonly dash: Pick<OffroadDash, 'descent'>) {}

  /** On or off. Returns what the player is told. */
  next(speed: number, low: boolean): string {
    if (!this.on && !low) return 'Hill descent control works only in 4L: {driveMode}';
    this.on = !this.on;
    this.begin(speed);
    this.show();
    return this.on ? 'Hill descent control on: let go of both pedals, and it holds your speed' : 'Hill descent control off';
  }

  off(): void {
    this.on = false;
    this.begin(0);
    this.show();
  }

  private begin(speed: number): void {
    this.brake = this.pace = this.sum = 0;
    this.goal = Math.abs(speed);
    this.keeps = clamp(this.goal, slowest, fastest);
  }

  /**
   * Once per tick, before the brakes. `speed` is that of the vehicle, `wheels` how fast its wheels roll, both m/s and either way; the pedals 0 to 1. `slope`: how far down the pedal would have to be
   * to hold it on this hill, which is what it begins with; 0 on the level and uphill.
   */
  tick(dt: number, low: boolean, speed: number, wheels: number, throttle: number, pedal: number, slope: number): void {
    if (!low) this.on = false;
    const v = Math.abs(speed);
    const driven = throttle > TOUCH || pedal > TOUCH;
    if (!this.on || driven || v > this.n.pauses) {
      if (this.on) this.begin(v);
      this.driven = driven;
      this.show();
      return;
    }
    if (this.driven) {
      this.begin(v);
      this.sum = slope;
    }
    this.driven = false;
    this.goal += clamp(this.keeps - this.goal, -slows * dt, slows * dt);
    const off = v - this.goal;
    if (v > slides.above && Math.abs(wheels) < v * (1 - slides.share)) this.sum = Math.max(0, this.sum - eases * dt);
    else this.sum = clamp(this.sum + off * builds * dt, 0, most);
    this.brake = clamp(this.sum + off * gain, 0, most);
    this.pace = slope > helps ? this.goal : 0;
    this.show();
  }

  private show(): void {
    const { descent } = this.dash;
    descent.on = this.on;
    descent.holds = this.on && this.brake > holds;
    descent.mph = this.on ? this.keeps / MPH : 0;
  }
}
