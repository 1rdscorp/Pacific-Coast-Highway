/**
 * What a 4x4 tells its driver, who may never have sat in one: which of its switches would help right now. It speaks up when something has gone on for a while, one sentence at a time, and then not
 * again for minutes, unless he has come out of there with the winch or has been put back, and is stuck anew. Whoever has found a switch by himself is not told about it.
 */
import { MPS_TO_MPH } from '../../core/math';
import type { Drive, TirePressure } from '../Vehicle';

export interface OffroadState {
  /** Somebody drives, and not auto-drive. */
  byHand: boolean;
  drive: Drive;
  /** Axles that the driver has locked, and hill descent control. */
  lockers: number;
  descent: boolean;
  tires: TirePressure;
  /** Forwards, m/s; rise of the ground per metre that way; both pedals, 0 to 1. */
  speed: number;
  slope: number;
  throttle: number;
  brake: number;
  /** All wheels are on asphalt or concrete; and the fastest that rubber slides over the ground, m/s. */
  paved: boolean;
  slides: number;
  /** A wheel runs away, and the computer holds the engine back. */
  reined: boolean;
  /** The cable of its winch holds it back. */
  held: boolean;
  /** Its winch is hooked on; and it is there to put the vehicle back onto its wheels, where no gear helps. */
  hooked: boolean;
  righting: boolean;
}

interface Hint {
  /** For so many seconds it has to be true. Short breaks do not count: the time runs down again half as fast. */
  after: number;
  when(now: OffroadState): boolean;
  says: string;
  /** For whoever is stuck. */
  stuck?: true;
}

/** What it has said stays on the screen for about so many seconds. */
const READS = 7;
/** The same again only after so many seconds. */
const AGAIN = 240;

/** Wheels that slide over the ground faster than this spin, m/s. But while the vehicle stands still, slower than the second number, traction control hardly lets them: then the third one counts. */
const SPINS = { from: 1, standing: 0.5, held: 0.3 };
const spins = ({ slides, speed }: OffroadState): boolean => slides > (Math.abs(speed) < SPINS.standing ? SPINS.held : SPINS.from);

/** While the cable holds it, nothing else would help. */
const HELD: Hint = { after: 1, when: (s) => s.held && s.throttle > 0.2 && Math.abs(s.speed) < 0.5, says: 'The cable of the winch holds it back. {winch} lets go.' };
const HINTS: readonly Hint[] = [
  HELD,
  { after: 1.5, when: (s) => s.drive === '2H' && !s.paved && spins(s) && s.throttle > 0.2 && Math.abs(s.speed) < 12, says: 'The wheels are spinning. {driveMode} switches to 4H.', stuck: true },
  { after: 2, when: (s) => s.drive === '4H' && !s.paved && s.throttle > 0.4 && Math.abs(s.speed) < 1.5 && (s.slope > 0.2 || s.slides > 1 || s.reined), says: 'Too steep or too rough for 4H? Stop, and {driveMode} switches to 4L.', stuck: true },
  // whoever is stuck on a hill rocks back and forth there
  { after: 2.5, when: (s) => s.drive === '4L' && !s.lockers && s.throttle > 0.25 && Math.abs(s.speed) < 1 && (s.slides > 0.5 || s.reined), says: 'A wheel has lost its grip. {lockers} locks the rear axle.', stuck: true },
  { after: 4, when: (s) => s.drive === '4L' && !s.descent && s.brake > 0.05 && s.slope < -0.15 && s.speed > 0.3, says: '{hillDescent} switches on hill descent control: it holds your speed without the brake.' },
  { after: 3, when: (s) => s.drive === '4L' && s.speed > 25 / MPS_TO_MPH, says: 'Too fast for 4L. Stop, and {driveMode} switches to 2H.' },
  { after: 15, when: (s) => s.drive === '4H' && s.paved && s.speed > 30 / MPS_TO_MPH, says: '4H is not for pavement. {driveMode} switches to 2H.' },
  { after: 5, when: (s) => s.tires !== 'road' && s.paved && s.speed > 50 / MPS_TO_MPH, says: 'The tires are soft and get hot at this speed. Stop and pump them up: {tirePressure}.' },
];

export class OffroadAdvice {
  /** Seconds for which each of them has been true, and since it was said. */
  private readonly lasts = HINTS.map(() => 0);
  private readonly told = HINTS.map(() => Infinity);
  private silent = Infinity;
  private hooked = false;

  constructor(private readonly say: (message: string) => void) {}

  /** It has been put down somewhere: nothing has gone on for any time there. */
  placed(): void {
    this.lasts.fill(0);
    this.anew();
  }

  /** If it gets stuck from here on, that is another time. */
  private anew(): void {
    HINTS.forEach(({ stuck }, k) => { if (stuck) this.told[k] = Infinity; });
  }

  /** Once per tick. */
  tick(dt: number, now: OffroadState): void {
    const { lasts, told } = this;
    this.silent += dt;
    if (this.hooked && !now.hooked) this.anew();
    this.hooked = now.hooked;
    for (let k = 0; k < HINTS.length; k++) {
      const hint = HINTS[k]!;
      told[k]! += dt;
      lasts[k] = now.byHand && !now.righting && (!now.held || hint === HELD) && hint.when(now) ? lasts[k]! + dt : Math.max(0, lasts[k]! - dt / 2);
      if (lasts[k]! < hint.after || told[k]! < AGAIN || this.silent < READS) continue;
      lasts[k] = told[k] = this.silent = 0;
      this.say(hint.says);
    }
  }
}
