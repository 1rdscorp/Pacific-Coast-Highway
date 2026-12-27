/** What tells the driver something: the clicks of the turn signals, in time with their lamps; the lever and the switches; and the buzzer that warns of low air. */
import { SHOTS } from '../../config/sound';
import { LEVERS, SIGNALS } from '../../config/voices';
import { shot, type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import type { Outside, Vehicle } from '../../vehicles/Vehicle';

/** The clicks come from behind the steering wheel, a little to the left. */
const SIDE = -0.15;

export class Signals implements Voice {
  private readonly buzzer: Layer;
  private vehicle: Vehicle | null = null;
  /** How everything was switched a frame ago. */
  private flash = false;
  private signal: Outside['signal'] = 'off';
  private enclosed = 0;
  private near = true;
  private warns = false;
  /** What has just been heard. */
  private click: 'signalOn' | 'signalOff' | null = null;
  private lever = false;
  private pressed = false;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    this.buzzer = new Layer(desk.context, desk.buses.signals, () => recordings.get('buzzer'));
  }

  listen({ vehicle, enclosed, away, view }: Heard): number {
    const { outside: { flash, signal }, dash: { lamps }, noises } = vehicle;
    const same = vehicle === this.vehicle;
    this.vehicle = vehicle;
    this.click = same && flash !== this.flash ? (flash ? 'signalOn' : 'signalOff') : null;
    this.lever = same && signal !== this.signal;
    this.pressed = false;
    for (const { what } of noises) this.pressed ||= what === 'switch';
    this.flash = flash;
    this.signal = signal;
    this.enclosed = enclosed;
    this.near = view !== 'fly' || away < SIGNALS.near;
    this.warns = lamps.lowAir;
    return -Infinity; // all of it is short, or a warning
  }

  sound(ear: Ear, total: number): void {
    const { enclosed, near } = this;
    if (near && this.click) {
      const less = SIGNALS.outside * (1 - enclosed);
      this.play(this.click === 'signalOn' ? 'signal-on' : 'signal-off', ear.loop(shot(SHOTS[this.click], total) + less));
    }
    // the hand on the lever is only there for whoever sits beside it
    if (this.lever && enclosed > 0) this.play('signal-lever', ear.loop(Math.max(LEVERS.switches[0] + 2, total - 8)) * enclosed);
    if (this.pressed && enclosed > 0) this.play('signal-lever', ear.loop(Math.max(LEVERS.switches[0], total - 11)) * enclosed, 1.35);
    this.buzzer.set(this.warns ? ear.loop(shot(SHOTS.lowAir, total)) * enclosed : 0);
  }

  private play(name: string, gain: number, rate = 1): void {
    const { desk, recordings } = this.context;
    shoot(desk.context, desk.buses.signals, recordings.get(name), { gain, rate, pan: SIDE * this.enclosed });
  }

  dispose(): void {
    this.buzzer.dispose();
  }
}
