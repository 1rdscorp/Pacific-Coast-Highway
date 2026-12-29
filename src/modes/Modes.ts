/**
 * Free Drive, Delivery and Driving School: which of them goes on, and what it does to the rest of the game. A job or a lesson is a `Session` that only watches the drive. Whatever it needs from the game goes
 * through here: the vehicle, the place to start, cones, an empty road, and the end.
 */
import { SCHOOL, STARS } from '../config/modes';
import type { WeatherName } from '../config/conditions';
import type { TrafficLevel } from '../config/traffic';
import type { RoadPath } from '../map/RoadPath';
import type { Manner } from '../vehicles/Autopilot';
import type { VehicleId } from '../vehicles/catalog';
import { courseOf } from './courses';
import { Delivery, timeFor } from './Delivery';
import { Lesson } from './Lesson';
import { Records } from './Records';
import { starsFor } from './ScoreCard';
import type { Course, JobSpec, LessonSpec, Moment, Result, Session, Spot, StartSpec } from './types';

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
  private course: Course = { jobs: [], lessons: [] };
  private map = '';
  private road!: RoadPath;
  /** What it was like outside before the lesson. */
  private before: Outside | null = null;

  constructor(private readonly host: Host) {}

  /** The map has been loaded. */
  open(map: string, road: RoadPath): void {
    this.map = map;
    this.road = road;
    this.course = courseOf(map);
  }

  get jobs(): readonly JobSpec[] { return this.course.jobs; }
  get lessons(): readonly LessonSpec[] { return this.course.lessons; }

  /** Which vehicle a job or a lesson needs. */
  vehicleFor(mode: 'delivery' | 'school', id: string): VehicleId {
    return this.find(mode, id)!.vehicle;
  }

  best(mode: 'delivery' | 'school', id: string): number | null {
    return this.records.of(this.name(mode, id));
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
    const what = this.name(mode, id);
    const before = this.records.of(what);
    const list: readonly { id: string; title: string }[] = mode === 'delivery' ? this.jobs : this.lessons;
    const next = list[list.findIndex((one) => one.id === id) + 1];
    return {
      mode, id, title, passed, score, seconds, tip, before, best: passed && this.records.add(what, score),
      headline: headline || (passed ? 'Passed' : 'Not passed yet'), stars: starsFor(score, passed), lines,
      next: next ? { id: next.id, title: next.title } : null,
    };
  }
}
