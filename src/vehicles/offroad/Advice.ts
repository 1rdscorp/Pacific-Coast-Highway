/**
 * What a 4x4 tells its driver, who may never have sat in one: which of its switches would help right now. It speaks up when something has gone on for a while, one sentence at a time, and then not
 * again for minutes. Whoever has found a switch by himself is not told about it.
 */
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
}

interface Hint {
  /** For so many seconds it has to be true. Short breaks do not count: the time runs down again half as fast. */
  after: number;
  when(now: OffroadState): boolean;
  says: string;
}

const MPH = 0.44704;
/** What it has said stays on the screen for about so many seconds. */
const READS = 7;
/** The same again only after so many seconds. */
const AGAIN = 240;

const HINTS: readonly Hint[] = [
  { after: 1.5, when: (s) => s.drive === '2H' && !s.paved && s.slides > 1 && s.throttle > 0.2 && Math.abs(s.speed) < 12, says: 'The wheels are spinning. {driveMode} switches to 4H.' },
  { after: 2, when: (s) => s.drive === '4H' && !s.paved && s.throttle > 0.4 && Math.abs(s.speed) < 1.5 && (s.slope > 0.2 || s.slides > 1), says: 'Too steep or too rough for 4H? Stop, and {driveMode} switches to 4L.' },
  { after: 2.5, when: (s) => s.drive === '4L' && !s.lockers && s.throttle > 0.25 && Math.abs(s.speed) < 0.4 && s.slides > 0.5, says: 'A wheel has lost its grip. {lockers} locks the rear axle.' },
  { after: 4, when: (s) => s.drive === '4L' && !s.descent && s.brake > 0.05 && s.slope < -0.15 && s.speed > 0.3, says: '{hillDescent} switches on hill descent control: it holds your speed without the brake.' },
  { after: 3, when: (s) => s.drive === '4L' && s.speed > 25 * MPH, says: 'Too fast for 4L. Stop, and {driveMode} switches to 2H.' },
  { after: 15, when: (s) => s.drive === '4H' && s.paved && s.speed > 30 * MPH, says: '4H is not for pavement. {driveMode} switches to 2H.' },
  { after: 5, when: (s) => s.tires !== 'road' && s.paved && s.speed > 50 * MPH, says: 'The tires are soft and get hot at this speed. Stop and pump them up: {tirePressure}.' },
];

export class OffroadAdvice {
  /** Seconds for which each of them has been true, and since it was said. */
  private readonly lasts = HINTS.map(() => 0);
  private readonly told = HINTS.map(() => Infinity);
  private silent = Infinity;

  constructor(private readonly say: (message: string) => void) {}

  /** It has been put down somewhere: nothing has gone on for any time there. */
  placed(): void {
    this.lasts.fill(0);
  }

  /** Once per tick. */
  tick(dt: number, now: OffroadState): void {
    const { lasts, told } = this;
    this.silent += dt;
    for (let k = 0; k < HINTS.length; k++) {
      const hint = HINTS[k]!;
      told[k]! += dt;
      lasts[k] = now.byHand && hint.when(now) ? lasts[k]! + dt : Math.max(0, lasts[k]! - dt / 2);
      if (lasts[k]! < hint.after || told[k]! < AGAIN || this.silent < READS) continue;
      lasts[k] = told[k] = this.silent = 0;
      this.say(hint.says);
    }
  }
}
