/** Those who watch how somebody drives, and take points off the card: for speeding, hard braking, hot brakes, damage, and for going over the lines. */
import { COSTS, SCHOOL } from '../config/modes';
import { MPS_TO_MPH } from '../core/math';
import type { RoadPath } from '../map/RoadPath';
import type { ScoreCard } from './ScoreCard';
import type { Moment } from './types';

/** Tells the player something, once. */
export type Tell = (text: string) => void;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
export const seconds = (n: number): string => plural(Math.max(1, Math.round(n)), 'second');

export const RULES = {
  Speeding: { most: COSTS.speeding.most, says: ({ times }: { times: number }) => (times ? `${seconds(times)} too fast` : 'Within the limits') },
  Braking: { most: COSTS.braking.most, says: ({ times }: { times: number }) => (times ? `${plural(times, 'hard stop')}` : 'Smooth') },
  'Hot brakes': { most: COSTS.hotBrakes.most, says: ({ times }: { times: number }) => (times ? `${seconds(times)} too hot` : 'Never too hot') },
  Damage: { says: ({ lost }: { lost: number }) => (lost ? `${Math.ceil(lost)}% damaged` : 'Not a scratch') },
  'Put back': { says: ({ times }: { times: number }) => (times ? plural(times, 'time') : 'Never') },
  Cones: { says: ({ times }: { times: number }) => (times ? `${plural(times, 'cone')} knocked over` : 'All of them stand') },
  Lines: { most: SCHOOL.lines.most, says: ({ times }: { times: number }) => (times ? `${seconds(times)} over a line` : 'Always between them') },
  Speed: { most: SCHOOL.pace.most, says: ({ times }: { times: number }) => (times ? `${seconds(times)} too fast or too slow` : 'Just right') },
} as const;

export class Speeding {
  private over = 0;
  private told = false;

  update({ dt, speed, limitMph }: Moment, card: ScoreCard, tell: Tell): void {
    const { over, grace, each, far, eachFar } = COSTS.speeding;
    const by = Math.abs(speed) * MPS_TO_MPH - limitMph;
    this.over = by > over ? this.over + dt : 0;
    if (!this.over) this.told = false;
    if (this.over <= grace) return;
    if (!this.told) tell('Too fast. That costs points.');
    this.told = true;
    card.lose('Speeding', (by > far ? eachFar : each) * dt, dt);
  }
}

export class HardBraking {
  private before: number | null = null;
  private smooth = 0;
  private lasts = 0;
  private counted = false;
  private sinceBlow = Infinity;

  /** `limit`: harder than this is too hard, m/s^2. */
  constructor(private readonly limit: number) {}

  update({ dt, speed, crashes }: Moment, card: ScoreCard, tell: Tell): void {
    const { seconds: least, slowest, each } = COSTS.braking;
    if (dt <= 0) return;
    this.sinceBlow = crashes?.blows.length ? 0 : this.sinceBlow + dt;
    const now = Math.abs(speed);
    const slows = this.before === null ? 0 : (this.before - now) / dt;
    this.before = now;
    this.smooth += (slows - this.smooth) * Math.min(1, dt / 0.15);
    if (this.sinceBlow < 1) { // that was a crash, and counts as one
      this.smooth = this.lasts = 0;
      return;
    }
    this.lasts = this.smooth > this.limit && now > slowest ? this.lasts + dt : 0;
    if (this.smooth < this.limit * 0.6) this.counted = false;
    if (this.lasts < least || this.counted) return;
    this.counted = true;
    card.lose('Braking', each);
    tell('Hard braking');
  }

  jump(): void {
    this.before = null;
    this.smooth = this.lasts = 0;
  }
}

export class HotBrakes {
  private told = false;

  update({ dt, vehicle: { dash: { truck } } }: Moment, card: ScoreCard, tell: Tell): void {
    if (!truck || truck.drum < truck.fades) return;
    if (!this.told) tell('The brakes are too hot. Use {engineBrake}, and a lower speed.');
    this.told = true;
    card.lose('Hot brakes', COSTS.hotBrakes.each * dt, dt);
  }
}

export class Damage {
  /** Percent since the player was told last. */
  private untold = 0;
  private wait = 0;

  update({ dt, crashes, signs, vehicle }: Moment, card: ScoreCard, tell: Tell): void {
    const { joules, scraping, ground, sign } = COSTS.damage;
    let percent = signs * sign;
    for (const { energy, what } of crashes?.blows ?? []) if (what !== 'ground' || energy > ground) percent += energy / joules;
    if (crashes && !(vehicle.steel && crashes.scraping.what === 'ground')) percent += (crashes.scraping.force * crashes.scraping.speed * scraping * dt) / joules;
    if (percent > 0) card.lose('Damage', percent);
    this.untold += percent;
    this.wait = percent > 0 ? 0.6 : this.wait - dt;
    if (this.untold < 1 || this.wait > 0) return; // a crash is many blows
    tell(`Damage: ${Math.ceil(card.lost('Damage') - 1e-6)}%`);
    this.untold = 0;
  }
}

/** From the centreline to the white line, and to the edge of the asphalt, metres. */
const LINE = 3.65;
const ASPHALT = 4.2;

/** Whether the vehicle keeps between its lines. No driver can do that with a long trailer in a tight bend: there the tractor counts, and it may use the asphalt beside the white line. */
export class Lines {
  private over = 0;
  /** How far it is over one of them now, metres, and on which side. */
  by = 0;
  side: 'left' | 'right' = 'left';

  constructor(private readonly road: RoadPath) {}

  /** Tells whether it has been over a line for more than a moment. */
  look({ dt, direction, outlines, vehicle: { dash: { truck } } }: Moment): boolean {
    let [left, right] = [Infinity, -Infinity];
    for (const { x, z } of outlines[0]!) {
      const at = this.road.locate(x, z);
      if (!at) continue;
      left = Math.min(left, at.d * direction);
      right = Math.max(right, at.d * direction);
    }
    const [inner, outer] = [-left, right - (truck ? ASPHALT : LINE)];
    this.side = inner > outer ? 'left' : 'right';
    this.by = Math.max(inner, outer);
    this.over = this.by > 0.05 ? this.over + dt : 0;
    return this.over > SCHOOL.lines.grace;
  }
}
