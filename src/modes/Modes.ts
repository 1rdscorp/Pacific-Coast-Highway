/**
 * Free Drive, Off-Road, Delivery and Driving School: which of them goes on, and what it does to the rest of the game. A trail, a job or a lesson is a `Session` that only watches the
 * drive. Whatever it needs from the game goes through here: the vehicle, the place to start, cones, an empty road, and the end.
 */
import { SCHOOL, STARS } from '../config/modes';
import type { WeatherName } from '../config/conditions';
import type { TrafficLevel } from '../config/traffic';
import type { Byway } from '../map/Byway';
import type { RoadPath } from '../map/RoadPath';
import type { Manner } from '../vehicles/Autopilot';
import type { VehicleId } from '../vehicles/catalog';
import { Delivery, timeFor } from './Delivery';
import { Lesson } from './Lesson';
import { Records } from './Records';
import { starsFor } from './ScoreCard';
import { Times } from './Times';
import { TrailRun } from './TrailRun';
import type { Course, JobSpec, LessonSpec, Moment, Result, Session, Spot, StartSpec, TrailSpec } from './types';

/** What the player has chosen of all this, and gets back after a lesson. */
export interface Outside { clock: number; weather: WeatherName; pace: number; traffic: TrafficLevel }

/** What the modes may do with the game. */
export interface Host {
  /** The world outside, now. */
  outside(): Outside;
  setOutside(outside: Outside): void;
  /** Puts the vehicle there for a new drive. */
  begin(start: StartSpec): void;
  showCones(cones: readonly Spot[]): void;
  /** Nobody else stops there. */
  keepFree(at: { s: number; d: number } | null): void;
  toast(text: string): void;
  result(result: Result): void;
}

export class Modes {
  session: Session | null = null;
  readonly records = new Records();
  readonly times = new Times();
  private course: Course = { jobs: [], lessons: [] };
  private map = '';
  private road!: RoadPath;
  private byways: readonly Byway[] = [];
  /** Those of which the map has the road as well. */
  trails: readonly TrailSpec[] = [];
  /** What it was like outside before the lesson. */
  private before: Outside | null = null;

  constructor(private readonly host: Host) {}

  /** The map has been loaded, and this is what it offers. */
  open(map: string, road: RoadPath, course: Course, byways: readonly Byway[] = []): void {
    this.map = map;
    this.road = road;
    this.course = course;
    this.byways = byways;
    this.trails = (course.trails ?? []).filter(({ id }) => this.trail(id));
  }

  get jobs(): readonly JobSpec[] { return this.course.jobs; }
  get lessons(): readonly LessonSpec[] { return this.course.lessons; }
  /** The road of a trail. */
  trail(id: string): Byway | undefined { return this.byways.find((byway) => byway.id === id); }

  /** Which vehicle a job or a lesson needs. */
  vehicleFor(mode: 'delivery' | 'school', id: string): VehicleId {
    return this.find(mode, id)!.vehicle;
  }

  best(mode: 'delivery' | 'school', id: string): number | null {
    return this.records.of(this.name(mode, id));
  }

  /** The best time on a trail with this vehicle, seconds. */
  bestTime(id: string, vehicle: VehicleId): number | null {
    return this.times.of(`${this.name('offroad', id)}/${vehicle}`);
  }

  private name(mode: string, id: string): string {
    return `${this.map}/${mode}/${id}`;
  }

  private find(mode: 'delivery' | 'school', id: string): JobSpec | LessonSpec | undefined {
    return (mode === 'delivery' ? this.jobs : this.lessons as readonly (JobSpec | LessonSpec)[]).find((one) => one.id === id);
  }

  /** Begins a job or a lesson. Its vehicle is there already, and drives like this. */
  start(mode: 'delivery' | 'school', id: string, manner: Manner): void {
    const { host, road } = this;
    const spec = this.find(mode, id);
    if (!spec) return;
    this.stop();
    if (mode === 'school') {
      this.before = host.outside();
      host.setOutside({ clock: SCHOOL.hour, weather: 'clear', pace: 0, traffic: 'none' });
      this.session = new Lesson(spec as LessonSpec, road);
    } else {
      const job = spec as JobSpec;
      const { weather, traffic } = host.outside();
      this.session = new Delivery(job, road, timeFor(job, road, manner, { weather, traffic }));
      host.keepFree(job.bay);
    }
    host.showCones(this.session.cones);
    host.begin(this.session.start);
  }

  /** A trail against the clock, from the place beside its beginning. */
  startTrail(id: string, vehicle: VehicleId): void {
    const spec = this.trails.find((one) => one.id === id);
    if (!spec) return;
    this.stop();
    this.session = new TrailRun(spec, this.trail(id)!, vehicle, this.bestTime(id, vehicle));
    this.host.begin(this.session.start);
  }

  /** In Free Drive somebody has turned into a smaller road with a 4x4, `s` metres along it. If that is a trail, and he comes to its first sign, its clock runs for him too. */
  turnsInto(id: string, s: number, vehicle: VehicleId): void {
    if (this.session) return;
    const spec = this.trails.find((one) => one.id === id);
    if (spec && s < spec.from) this.session = new TrailRun(spec, this.trail(id)!, vehicle, this.bestTime(id, vehicle), true);
  }

  /** The player does something else. Only what he has chosen himself keeps him from that. Tells whether he may. */
  givesWay(): boolean {
    if (this.session?.joined) this.stop();
    return !this.chosen;
  }

  /** The delivery, the lesson or the run that the player has chosen himself and that goes on, or null. */
  get chosen(): Session | null {
    const { session } = this;
    return session && !session.over && !session.joined ? session : null;
  }

  /** It is over, or the player wants to do something else. Afterward everything is as it was before. */
  stop(): void {
    const { host, before } = this;
    if (this.session) {
      host.showCones([]);
      host.keepFree(null);
    }
    this.session = null;
    this.before = null;
    if (before) host.setOutside(before);
  }

  /** The player has changed something in the middle of a lesson: he keeps that afterward. */
  chose(what: Partial<Outside>): void {
    if (this.before) Object.assign(this.before, what);
  }

  /** Once per frame, while somebody drives. */
  update(moment: Moment): void {
    const { session, host } = this;
    if (!session || session.over) return;
    session.update(moment);
    if (session.left) return this.stop();
    for (const text of session.news.splice(0)) host.toast(text);
    if (session.over) host.result(this.judge(session));
  }

  /** `R`: where to begin again. Null for the nearest place on the road. */
  putBack(): StartSpec | null {
    return this.session && !this.session.over ? this.session.putBack() : null;
  }

  private judge(session: Session): Result {
    const { mode, id, title } = session;
    const { passed: through, score, headline, lines, seconds, tip } = session.over!;
    const passed = through && score >= STARS.pass;
    const timed = mode === 'offroad';
    const what = this.name(mode, id);
    const before = timed ? this.bestTime(id, session.vehicle) : this.records.of(what);
    const list: readonly { id: string; title: string }[] = timed ? this.trails.map((one) => ({ id: one.id, title: this.trail(one.id)!.name })) : mode === 'delivery' ? this.jobs : this.lessons;
    const next = list[list.findIndex((one) => one.id === id) + 1];
    if (timed) return {
      mode, id, title, passed: true, score: 0, seconds, tip, before, best: this.times.add(`${what}/${session.vehicle}`, seconds), headline, stars: null, lines, next: next ?? null, ...(session.joined ? { joined: true } : {}),
    };
    return {
      mode, id, title, passed, score, seconds, tip, before, best: passed && this.records.add(what, score),
      headline: headline || (passed ? 'Passed' : 'Not passed yet'), stars: starsFor(score, passed), lines,
      next: next ? { id: next.id, title: next.title } : null,
    };
  }
}
