/** A lesson of the driving school: a few things to do, one after the other. */
import { COSTS, PARKED, SCHOOL } from '../config/modes';
import { MPS_TO_MPH } from '../core/math';
import type { RoadPath } from '../map/RoadPath';
import { advice, Bay } from './Bay';
import { bendsBetween, type Bend } from './roadTime';
import { ScoreCard } from './ScoreCard';
import type { LessonSpec, Live, Moment, Session, Spot, StartSpec, StepSpec } from './types';
import { Damage, HardBraking, HotBrakes, Lines, RULES, seconds as inSeconds, type Tell } from './watchers';

/** Every step tells what to do now, how far that is, and when it is done. */
interface Step {
  /** Metres to its end, or null. */
  metres: number | null;
  hint: string | null;
  mph?: number;
  done: boolean;
  /** Where to begin again after `R`. Null for the nearest place on the road. */
  again: StartSpec | null;
  update(m: Moment): void;
}

/** From here to there. */
class Drive implements Step {
  metres: number;
  hint: string | null;
  mph?: number;
  done = false;
  readonly again = null;
  private readonly bends: Bend[];
  /** The bend at hand, and whether it has gone well so far. */
  private at = 0;
  private well = true;
  private off = 0;
  private seconds = 0;
  private readonly allowed: number;
  private readonly lines: Lines;

  constructor(private readonly spec: Extract<StepSpec, { do: 'drive' }>, private readonly from: number, private readonly direction: 1 | -1, road: RoadPath, private readonly card: ScoreCard, private readonly tell: Tell) {
    this.metres = Math.abs(spec.to - from);
    this.hint = spec.says;
    this.lines = new Lines(road);
    this.bends = spec.bends ? bendsBetween(road, from, spec.to) : [];
    this.allowed = spec.bends ? SCHOOL.time.factor * this.fair(road) : Infinity;
  }

  /** Seconds at the speeds on the plates, and at the limit between them. */
  private fair(road: RoadPath): number {
    let sum = 0;
    for (let s = this.from; (this.spec.to - s) * this.direction > 0; s += this.direction * road.spacing) {
      const bend = this.bends.find((b) => (s - b.from) * this.direction >= -SCHOOL.bends.tells / 2 && (b.to - s) * this.direction >= 0);
      sum += road.spacing / ((bend?.mph ?? Math.min(40, road.nearestValue('limit', s))) / MPS_TO_MPH);
    }
    return sum;
  }

  update(m: Moment): void {
    const { spec, card, tell, direction } = this;
    const ahead = (spec.to - m.s) * direction;
    this.metres = Math.max(0, ahead);
    this.seconds += Math.abs(m.speed) > 0.5 || this.seconds ? m.dt : 0;
    const over = this.lines.look(m);
    if (over) card.lose('Lines', SCHOOL.lines.each * m.dt, m.dt);
    const mph = Math.abs(m.speed) * MPS_TO_MPH;
    this.hint = over ? `You are over the ${this.lines.side === 'left' ? 'yellow line. Steer right' : 'white line. Steer left'}.` : spec.says;
    if (Math.abs(m.d) > SCHOOL.astray) this.hint = 'That is not the way. Press {reset} to get back on the road.';
    if (spec.pace) this.pace(m, mph, spec.pace, over);
    if (spec.bends) this.bend(m, mph, over);
    if (this.seconds > this.allowed) card.lose('Time', m.dt / SCHOOL.time.secondsEach, m.dt);
    if (ahead > 0) return;
    this.done = true;
    if (this.at < this.bends.length) this.judge(this.bends[this.at]!, false);
    if (spec.bends) tell('Finished');
  }

  private pace(m: Moment, mph: number, [least, most]: readonly [number, number], over: boolean): void {
    const begun = Math.abs(m.s - this.from) > 150;
    const wrong = mph > most + 1 || (begun && mph < least - 1);
    this.off = wrong ? this.off + m.dt : 0;
    if (this.off > SCHOOL.pace.grace) this.card.lose('Speed', SCHOOL.pace.each * m.dt, m.dt);
    this.mph = most;
    if (!over && this.off > 1) this.hint = mph > most ? `Too fast. Keep it below ${most} mph.` : `Too slow. Drive at ${least} mph or a little more.`;
  }

  private bend(m: Moment, mph: number, over: boolean): void {
    const bend = this.bends[this.at];
    delete this.mph;
    if (!bend) return;
    const { direction } = this;
    const { tells, over: allowed } = SCHOOL.bends;
    const before = (bend.from - m.s) * direction;
    const after = (m.s - bend.to) * direction;
    if (before > tells) return;
    this.mph = bend.mph;
    if (before <= 0 && after <= 0) this.well &&= !over && mph <= bend.mph + allowed;
    if (!over) this.hint = before > 0 && mph > bend.mph + allowed ? `Brake now: ${bend.side} bend, ${bend.mph} mph.` : `${bend.side === 'left' ? 'Left' : 'Right'} bend: ${bend.mph} mph.`;
    if (after <= 0) return;
    this.judge(bend, this.well);
    this.at++;
    this.well = true;
  }

  private judge(bend: Bend, well: boolean): void {
    this.card.lose('Bends', well ? 0 : 100 / this.bends.length, well ? 0 : 1);
    this.tell(well ? `Good: ${bend.side} bend` : `The speed for that ${bend.side} bend was ${bend.mph} mph, between the lines`);
  }
}

/** Into a bay, and stop. */
class Park implements Step {
  metres: number | null = null;
  hint: string | null;
  done = false;
  readonly again: StartSpec;
  private readonly bay: Bay;
  private stands = 0;
  private way: 1 | -1 | 0 = 0;
  private shunts = 0;
  private seconds = 0;

  /** `start`: where the lesson begins, if this is the first thing to do in it. Otherwise he comes along the road to the bay, that way. */
  constructor(private readonly spec: Extract<StepSpec, { do: 'park' }>, private readonly start: StartSpec | null, private readonly direction: 1 | -1, road: RoadPath, private readonly card: ScoreCard, private readonly tell: Tell) {
    this.bay = new Bay(spec.bay, road);
    this.hint = spec.says;
    this.again = start ?? { s: spec.bay.s - direction * SCHOOL.bay.again, direction };
  }

  update(m: Moment): void {
    const { spec, card } = this;
    const fit = this.bay.fit(m.outlines, m.facing);
    const slow = Math.abs(m.speed) < PARKED.speed;
    if (!slow) {
      const way = m.speed > 0 ? 1 : -1;
      if (this.way && way !== this.way && ++this.shunts > (spec.shunts ?? Infinity)) {
        card.lose('Shunting', SCHOOL.shunt);
        if (this.shunts === spec.shunts! + 1) this.tell('From now on every change of direction costs points');
      }
      this.way = way;
      this.seconds += m.dt;
    }
    if (this.seconds > (spec.par ?? Infinity)) card.lose('Time', m.dt / 5, m.dt);
    this.stands = fit.inside && slow ? this.stands + m.dt : 0;
    this.done = this.stands > PARKED.seconds;
    const passed = !this.start && this.bay.ahead(m.s, this.direction) < -SCHOOL.bay.passed;
    this.hint = fit.inside ? 'That is it. Stop here.' : fit.touches && slow ? advice(fit) : passed ? 'You have passed it. Back up, or press {reset} to come at it again.' : spec.says;
  }
}

export class Lesson implements Session {
  readonly mode = 'school';
  readonly id: string;
  readonly title: string;
  readonly vehicle: LessonSpec['vehicle'];
  readonly start: StartSpec;
  readonly goal: number;
  readonly cones: readonly Spot[];
  readonly news: string[] = [];
  readonly live: Live;
  over: Session['over'] = null;
  private readonly card: ScoreCard;
  private readonly braking: HardBraking | null;
  private readonly brakes = new HotBrakes();
  private readonly damage = new Damage();
  private readonly tell: Tell = (text) => { this.news.push(text); };
  private step!: Step;
  private at = -1;
  private seconds = 0;
  private lies = 0;
  /** Where the step at hand has begun. */
  private from: number;

  constructor(private readonly spec: LessonSpec, private readonly road: RoadPath) {
    ({ id: this.id, title: this.title, vehicle: this.vehicle, start: this.start } = spec);
    this.from = spec.start.s;
    this.card = new ScoreCard(this.rules());
    this.braking = spec.steps.some((step) => step.do === 'drive') ? new HardBraking(spec.vehicle === 'car' ? COSTS.braking.car : COSTS.braking.truck) : null;
    this.cones = spec.steps.flatMap((step) => (step.do === 'park' ? new Bay(step.bay, road).cones : this.gate(step.to)));
    const last = spec.steps.at(-1)!;
    this.goal = last.do === 'park' ? last.bay.s : last.to;
    this.next();
    this.live = { next: spec.title, metres: this.step.metres, left: null, score: 100, hint: this.step.hint };
  }

  /** Only what this lesson is about costs points, and what goes wrong anywhere. */
  private rules(): ConstructorParameters<typeof ScoreCard>[0] {
    const { steps, vehicle } = this.spec;
    const drives = steps.flatMap((step) => (step.do === 'drive' ? [step] : []));
    const parks = steps.some((step) => step.do === 'park');
    const count = drives.flatMap((step) => (step.bends ? bendsBetween(this.road, this.start.s, step.to) : [])).length;
    return {
      ...(count ? { Bends: { says: ({ times }: { times: number }) => `${count - times} of ${count} taken well` } } : {}),
      ...(drives.length ? { Lines: RULES.Lines } : {}),
      ...(drives.some((step) => step.pace) ? { Speed: RULES.Speed } : {}),
      ...(drives.length ? { Braking: RULES.Braking } : {}),
      ...(vehicle !== 'car' && drives.length ? { 'Hot brakes': RULES['Hot brakes'] } : {}),
      ...(parks ? { Shunting: { most: 30, says: ({ times }: { times: number }) => (times ? `${times} more than allowed` : 'No more than allowed') } } : {}),
      Time: { most: SCHOOL.time.most, says: ({ times }) => (times ? `${inSeconds(times)} too long` : 'Quick enough') },
      Damage: RULES.Damage, Cones: RULES.Cones, 'Put back': RULES['Put back'],
    };
  }

  /** The finish: a cone on either side of the road. */
  private gate(s: number): Spot[] {
    return [-1, 1].map((side) => this.road.offset(s, side * (this.road.value(side < 0 ? 'paved_l' : 'paved_r', s) + 0.3)));
  }

  private next(): void {
    const { spec, road, card, tell } = this;
    const { direction } = spec.start;
    const step = spec.steps[++this.at];
    if (!step) return;
    this.step = step.do === 'drive' ? new Drive(step, this.from, direction, road, card, tell) : new Park(step, this.at === 0 ? spec.start : null, direction, road, card, tell);
    if (step.do === 'drive') this.from = step.to;
  }

  update(m: Moment): void {
    if (this.over) return;
    const { card, tell, live, spec } = this;
    if (Math.abs(m.speed) > 0.3 || this.seconds) this.seconds += m.dt;
    this.damage.update(m, card, tell);
    if (spec.steps[this.at]!.do === 'drive') {
      this.braking?.update(m, card, tell);
      this.brakes.update(m, card, tell);
    }
    if (m.cones) {
      card.lose('Cones', m.cones * COSTS.cone, m.cones);
      tell(m.cones > 1 ? 'You have hit some cones' : 'You have hit a cone');
    }
    this.step.update(m);
    if (this.step.done) {
      if (this.at < spec.steps.length - 1) tell('Good. Now the next one.');
      this.next();
    }
    this.lies = m.vehicle.upset ? this.lies + m.dt : 0;
    live.metres = this.step.metres;
    live.hint = this.step.hint;
    live.mph = this.step.mph;
    live.score = card.score;
    if (this.lies > COSTS.upset) this.end(false, 'Turned over');
    else if (card.lost('Damage') >= 100) this.end(false, 'Too much damage');
    else if (this.at >= spec.steps.length) this.end(true, '');
  }

  putBack(): StartSpec | null {
    this.card.lose('Put back', COSTS.putBack);
    this.braking?.jump();
    return this.step.again;
  }

  private end(passed: boolean, headline: string): void {
    const score = passed ? this.card.score : 0;
    this.over = { passed, headline, score, seconds: this.seconds, lines: this.card.lines, tip: score >= 95 ? null : this.spec.tip };
  }
}
