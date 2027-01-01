/** Springs and bodywork of a 4x4 that creak while it twists over rocks and ruts at walking pace, and the cable of its winch under a heavy load. */
import { CREAKS } from '../../config/trailSounds';
import { clamp, lerp, random, smoothstep } from '../../core/math';
import type { Vehicle } from '../../vehicles/Vehicle';
import { type Ear } from '../hearing';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { mph, ownOf, passes, suddenly } from './own';

/** A vehicle that turns faster than this has been put down somewhere, radians in one frame. */
const JUMPS = 0.5;
/** The cable is tight steel or cord, and the recording is that of a car: it is played faster. */
const CABLE = { rate: 1.9, softer: 4 };

export class Creaks implements Voice {
  private readonly any = random(61);
  private vehicle: Vehicle | null = null;
  private heard: Heard | null = null;
  private pitch = 0;
  private roll = 0;
  /** Radians until the next creak, and seconds until that of the cable. */
  private left: number = CREAKS.every[0];
  private cable: number = CREAKS.cable.every[0];
  /** How hard the one is that is due now, 0 to 1. Nothing is due below 0. */
  private body = -1;
  private tight = false;

  constructor(private readonly context: VoiceContext) {}

  listen(heard: Heard, dt: number): number {
    const { vehicle } = heard;
    const gear = vehicle.dash.offroad;
    const same = vehicle === this.vehicle;
    this.vehicle = vehicle;
    this.heard = heard;
    this.body = -1;
    this.tight = false;
    if (!gear || dt <= 0) return -Infinity;
    const moved = Math.abs(gear.pitch - this.pitch) + Math.abs(gear.roll - this.roll);
    this.pitch = gear.pitch;
    this.roll = gear.roll;
    const fast = moved / dt;
    const slow = 1 - smoothstep(CREAKS.below[0], CREAKS.below[1], mph(heard));
    if (same && moved < JUMPS && fast > CREAKS.least && slow > 0) {
      this.left -= moved * slow;
      if (this.left < 0) {
        this.left = lerp(CREAKS.every[0], CREAKS.every[1], this.any());
        this.body = clamp((fast - CREAKS.least) / (CREAKS.hard - CREAKS.least), 0, 1);
      }
    }
    const { from, every } = CREAKS.cable;
    if (gear.winch.turns === 'in' && gear.winch.load > from) {
      this.cable -= dt * (gear.winch.load / from);
      this.tight = this.cable < 0;
      if (this.tight) this.cable = lerp(every[0], every[1], this.any());
    }
    return -Infinity; // all of it is short
  }

  sound(ear: Ear): void {
    const { heard } = this;
    if (!heard) return;
    if (this.body >= 0) this.creak(heard, ear, CREAKS.softer * (1 - this.body), lerp(0.85, 1.15, this.any()));
    if (this.tight) this.creak(heard, ear, CABLE.softer, CABLE.rate * lerp(0.85, 1.15, this.any()));
  }

  private creak(heard: Heard, ear: Ear, less: number, rate: number): void {
    const { desk, recordings } = this.context;
    shoot(desk.context, desk.buses.road, recordings.get(this.any() < 0.5 ? 'creak-1' : 'creak-2'), {
      gain: suddenly(ear, ownOf(heard, CREAKS.level) - less - 3 * this.any()), rate, pan: 0.5 * (this.any() - 0.5), lowpass: passes(heard, 3500),
    });
  }

  dispose(): void { /* nothing of it goes on */ }
}
