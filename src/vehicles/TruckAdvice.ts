/**
 * What the truck tells its driver, who may never have driven one: that the engine brake saves the brakes on a long hill, that hot
 * brakes hold less, and that a full trailer tips over at speeds that nobody in a car would even notice. It speaks up when that
 * matters, and then not again for a while.
 */
import { damp } from '../core/math';
import type { LoadName } from './truckSpec';

/** Whoever rolls down a hill at least this steep and fast, brakes at work and the engine brake off: rise per metre, m/s, seconds of braking. */
const DOWNHILL = { grade: -0.035, speed: 9, braking: 5 };
/**
 * The trailer leans hard at this pull to the side, g: two thirds of what tips it over. Slower than `speed`, m/s, the keys do not steer
 * sharply enough for that. After a warning there is none for `again` seconds.
 */
const BEND = { full: 0.3, empty: 0.48, speed: 11, again: 60 };
/** The pull is smoothed over a moment, half-life in seconds. */
const SMOOTH = 0.08;
/** If the truck lies on its side so many seconds after such a pull, that was the reason. */
const REASON = 5;
/** What it says stays on the screen for about so many seconds. Only a bend cannot wait for that. */
const READS = 6;
/** Brakes have to cool down to this share of the temperature at which they begin to fade before the driver is told again. */
const COOLED = 0.8;

export interface TruckState {
  /** The trailer that is on, if any, and whether nobody but the player drives. */
  trailer: LoadName | null; byHand: boolean;
  /** Forwards, m/s; rise of the road per metre; how far the brake pedal is down. */
  speed: number; slope: number; pedal: number;
  /** Hottest drum, and where brakes begin to fade. */
  drum: number; fades: number;
  /** Step of the engine brake, 0 for off, and the highest one. */
  engineBrake: number; steps: number;
  /** Pull to the side that a bend causes on the trailer, g, whichever way. */
  pull: number;
  upset: boolean;
}

export class TruckAdvice {
  /** Seconds of braking on a long hill. Infinity once the driver knows about the engine brake. */
  private wasting = 0;
  /** The driver has been told that the brakes are fading, and they have not cooled down since. */
  private warned = false;
  private pull = 0;
  /** Seconds since the trailer last leaned hard, and since that was last mentioned. */
  private leaned = Infinity;
  private told = Infinity;
  /** Seconds since it last said something. */
  private silent = Infinity;
  /** The driver is just reading about the engine brake. */
  private readingDownhill = false;
  /** The truck lies on its side because it was too fast for a bend. */
  tipped = false;

  constructor(private readonly say: (message: string) => void) {}

  /** The driver has found the switch of the engine brake. */
  knowsEngineBrake(): void {
    this.wasting = Infinity;
    this.readingDownhill = false;
  }

  /** The truck has been put down somewhere, maybe for a new drive, with brakes that are not hot. */
  placed(start: boolean): void {
    this.pull = 0;
    this.leaned = this.silent = Infinity;
    this.tipped = false;
    if (start) this.warned = false;
  }

  /** Once per tick. */
  tick(dt: number, now: TruckState): void {
    this.silent += dt;
    this.pull += ((now.trailer ? now.pull : 0) - this.pull) * damp(SMOOTH, dt);
    this.told += dt;
    this.leaned = now.trailer && !now.upset && now.speed > BEND.speed && this.pull > BEND[now.trailer] ? 0 : this.leaned + dt;
    if (this.leaned === 0 && now.byHand) {
      if (this.told > BEND.again) {
        if (this.readingDownhill && this.silent < READS) this.wasting = 0; // that wipes it off the screen, so it has to come again
        this.tell(`Too fast for this bend.${now.trailer === 'full' ? ' A full trailer tips over well below the speed limit.' : ''}`);
      }
      this.told = 0;
    }
    if (!now.upset) this.tipped = false;
    else if (this.leaned < REASON) this.tipped = true;

    const downhill = now.trailer === 'full' && now.byHand && now.pedal > 0.1 && now.speed > DOWNHILL.speed && now.slope < DOWNHILL.grade;
    if (downhill) this.wasting += dt;
    if (downhill && this.wasting > DOWNHILL.braking && this.wasting < Infinity && this.silent > READS) {
      this.wasting = Infinity;
      if (!now.engineBrake) {
        this.tell('Long downhill: {engineBrake} switches on the engine brake and saves your brakes.');
        this.readingDownhill = true;
      }
    }

    const hot = now.drum > (this.warned ? COOLED : 1) * now.fades;
    if (hot && !this.warned && this.silent > READS) {
      this.tell(`The brakes are hot and hold less. ${this.remedy(now)}`);
      this.warned = true;
    } else if (!hot) this.warned = false;
  }

  private tell(message: string): void {
    this.silent = 0;
    this.readingDownhill = false;
    this.say(message);
  }

  private remedy({ byHand, engineBrake, steps }: TruckState): string {
    if (byHand && !engineBrake) return 'Slow down and use the engine brake: {engineBrake}.';
    return byHand && engineBrake < steps ? 'Slow down. {engineBrake} makes the engine brake stronger.' : 'Slow down, or stop and let them cool.';
  }
}
