/** A load that has to get somewhere on time and in one piece. */
import { COSTS, DELIVERY, PARKED } from '../config/modes';
import type { WeatherName } from '../config/conditions';
import type { TrafficLevel } from '../config/traffic';
import type { RoadPath } from '../map/RoadPath';
import type { Manner } from '../vehicles/Autopilot';
import { advice, Bay } from './Bay';
import { secondsFor } from './roadTime';
import { ScoreCard } from './ScoreCard';
import type { JobSpec, Live, Moment, Session, Spot, StartSpec } from './types';
import { Damage, HardBraking, HotBrakes, RULES, Speeding } from './watchers';

export interface Outside { weather: WeatherName; traffic: TrafficLevel }

/** Seconds that a delivery may take. */
export function timeFor(job: JobSpec, road: RoadPath, manner: Manner, { weather, traffic }: Outside): number {
  const { factor, extra, rain, fog, busy, full } = DELIVERY.time;
  const slower = (weather === 'rain' ? rain : weather === 'fog' ? fog : 1) * (traffic === 'full' ? full : traffic === 'busy' ? busy : 1);
  return Math.ceil((secondsFor(road, job.start.s, job.bay.s, manner) * factor * slower + extra) / 15) * 15;
}

export class Delivery implements Session {
  readonly mode = 'delivery';
  readonly id: string;
  readonly title: string;
  readonly vehicle: JobSpec['vehicle'];
  readonly start: StartSpec;
  readonly goal: number;
  readonly cones: readonly Spot[];
  readonly news: string[] = [];
  readonly live: Live;
  over: Session['over'] = null;
  private readonly bay: Bay;
  private readonly card = new ScoreCard({
    Time: { most: DELIVERY.late.most, says: ({ times }) => (times ? `${clock(times)} late` : 'On time') },
    Damage: RULES.Damage, Speeding: RULES.Speeding, Braking: RULES.Braking, 'Hot brakes': RULES['Hot brakes'], 'Put back': RULES['Put back'], Cones: RULES.Cones,
  });
  private readonly speeding = new Speeding();
  private readonly braking = new HardBraking(COSTS.braking.truck);
  private readonly brakes = new HotBrakes();
  private readonly damage = new Damage();
  private readonly tell = (text: string): void => { this.news.push(text); };
  private seconds = 0;
  private stands = 0;
  private lies = 0;
  /** The clock begins when he sets off. */
  private off = false;
  /** Where he was in the last frame. */
  private last: number | null = null;

  constructor(private readonly job: JobSpec, readonly road: RoadPath, private readonly allowed: number) {
    ({ id: this.id, title: this.title, vehicle: this.vehicle, start: this.start } = job);
    this.bay = new Bay(job.bay, road);
    this.goal = job.bay.s;
    this.cones = this.bay.cones;
    this.live = { next: job.to, metres: Math.abs(job.bay.s - job.start.s), left: allowed, score: 100, hint: 'Your time begins when you set off.' };
  }

  update(m: Moment): void {
    if (this.over) return;
    const { card, tell, live } = this;
    this.last = m.s;
    this.off ||= Math.abs(m.speed) > 0.5;
    if (this.off) this.seconds += m.dt;
    const late = this.seconds - this.allowed;
    if (late > 0) {
      if (late - m.dt <= 0) tell('Out of time. Bring it there anyway: being late only costs points.');
      card.lose('Time', m.dt / DELIVERY.late.secondsEach, m.dt);
    }
    this.speeding.update(m, card, tell);
    this.braking.update(m, card, tell);
    this.brakes.update(m, card, tell);
    this.damage.update(m, card, tell);
    if (m.cones) card.lose('Cones', m.cones * COSTS.cone, m.cones);
    this.lies = m.vehicle.upset ? this.lies + m.dt : 0;

    const fit = this.bay.fit(m.outlines, m.facing);
    this.stands = fit.inside && Math.abs(m.speed) < PARKED.speed ? this.stands + m.dt : 0;
    live.metres = Math.max(0, this.bay.ahead(m.s, m.direction));
    live.left = this.allowed - this.seconds;
    live.score = card.score;
    live.hint = this.hint(m, fit);

    if (this.lies > COSTS.upset) this.end(false, 'The truck has turned over');
    else if (card.lost('Damage') >= 100) this.end(false, 'The load is lost');
    else if (this.stands > PARKED.seconds) this.end(true, late > 0 ? 'Delivered late' : 'Delivered');
  }

  private hint(m: Moment, fit: ReturnType<Bay['fit']>): string | null {
    if (!this.off) return 'Your time begins when you set off.';
    if (fit.inside) return 'That is the place. Stop here.';
    const ahead = this.bay.ahead(m.s, m.direction);
    const side = this.bay.side(this.job.start.direction);
    if (fit.touches) return Math.abs(m.speed) < 0.5 ? advice(fit) : 'Get all of it between the cones, and stop.';
    if (m.direction !== this.job.start.direction) return Math.abs(m.speed) > 0.5 ? `${this.job.to} is the other way.` : null;
    if (this.missed(m)) return `You have passed it. Back up to the cones on the ${side}, or press {reset} to come at it again.`;
    if (ahead > DELIVERY.tells) return null;
    return ahead > 60 ? `Slow down. ${this.job.to} is on the ${side} in ${Math.round((ahead * 3.28084) / 100) * 100} ft, between the cones.` : `Pull in between the cones on the ${side}.`;
  }

  private missed({ s, direction }: Pick<Moment, 's' | 'direction'>): boolean {
    return this.bay.ahead(s, direction) < -DELIVERY.passed - this.job.bay.length / 2;
  }

  /** Whoever has driven past the place comes to it again. */
  putBack(): StartSpec | null {
    const { direction } = this.job.start;
    const again = this.last && this.missed({ s: this.last, direction }) ? { s: this.goal - direction * DELIVERY.again, direction } : null;
    this.card.lose('Put back', COSTS.putBack);
    this.braking.jump();
    this.stands = 0;
    return again;
  }

  private end(passed: boolean, headline: string): void {
    const { card, seconds } = this;
    const score = passed ? card.score : 0;
    this.over = { passed, headline, score, seconds, lines: card.lines, tip: passed ? tipFor(card) : 'Take it slower: a full trailer tips over long before a car would slide.' };
  }
}

/** What has cost most. */
function tipFor(card: ScoreCard): string | null {
  const worst = card.lines.sort((a, b) => b.lost - a.lost)[0]!;
  if (worst.lost < 3) return null;
  const tips: Record<string, string> = {
    Time: 'You need not speed. Keep rolling: every stop takes a loaded truck a minute.',
    Damage: 'Leave more room at the sides. The trailer cuts every corner.',
    Speeding: 'Watch the sign beside your speed: it turns yellow when you are too fast.',
    Braking: 'Look far ahead, and let the engine brake slow you down first.',
    'Hot brakes': 'Slow down before the grade begins, and let the engine brake hold you.',
    'Put back': 'Take tight bends at 25 mph and stay to the outside.',
    Cones: 'Swing wide, and pull in slowly.',
  };
  return tips[worst.what] ?? null;
}

/** "2:05". */
export const clock = (seconds: number): string => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;
