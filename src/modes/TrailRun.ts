/** A trail against the clock: from its first sign past every checkpoint to the last one. Nothing costs points there, but being put back on the trail costs time. */
import { TRAIL } from '../config/modes';
import type { Byway } from '../map/Byway';
import type { VehicleId } from '../vehicles/catalog';
import { clock } from './Delivery';
import type { Live, Moment, Session, Spot, StartSpec, TrailLive, TrailSpec } from './types';

const DEGREES = 180 / Math.PI;
const FEET = 3.28084;

export class TrailRun implements Session {
  readonly mode = 'offroad';
  readonly id: string;
  readonly title: string;
  readonly start: StartSpec;
  readonly goal: number;
  readonly cones: readonly Spot[] = [];
  readonly news: string[] = [];
  readonly live: Live & { trail: TrailLive };
  over: Session['over'] = null;
  /** The checkpoints, and behind them the finish. */
  private readonly gates: readonly number[];
  private runs = false;
  private at = 0;
  private seconds = 0;
  private backs = 0;
  private astray = 0;
  private steepest = 0;
  /** Where he was in the last frame, metres along the trail. */
  private last: number | null = null;

  constructor(private readonly spec: TrailSpec, readonly road: Byway, readonly vehicle: VehicleId, best: number | null) {
    this.id = spec.id;
    this.title = road.name;
    this.start = { ...spec.stop, direction: 1, byway: road.id };
    this.goal = spec.to;
    this.gates = [...spec.checkpoints.map(({ s }) => s), spec.to];
    this.live = {
      next: road.name, metres: spec.from, left: null, score: 100, hint: null,
      trail: { difficulty: road.level ?? 'easy', at: 0, of: spec.checkpoints.length, seconds: 0, best },
    };
  }

  update(m: Moment): void {
    if (this.over) return;
    const { live, gates, spec } = this;
    const last = this.last ?? m.s;
    this.last = m.s;
    const near = Math.abs(m.d) < this.road.edge(m.s, m.d) + TRAIL.beside;
    const passes = (gate: number): boolean => near && last < gate && m.s >= gate && m.s - last < TRAIL.jump;
    if (!this.runs) {
      live.metres = Math.max(0, spec.from - m.s);
      live.hint = 'The clock starts at the sign.';
      if (!passes(spec.from)) return;
      this.runs = true;
      this.news.push('Go!');
    }
    this.seconds += m.dt;
    const { dash: { offroad } } = m.vehicle;
    if (offroad && !m.vehicle.upset) this.steepest = Math.max(this.steepest, Math.abs(offroad.pitch), Math.abs(offroad.roll));
    const gate = gates[this.at]!;
    if (passes(gate)) {
      this.at++;
      if (this.at === gates.length) return this.end();
      this.news.push(`${spec.checkpoints[this.at - 1]!.name}: ${clock(this.seconds)}`);
    }
    this.astray = near ? 0 : this.astray + m.dt;
    live.metres = Math.abs(gates[this.at]! - m.s);
    live.trail.at = this.at;
    live.trail.seconds = this.seconds;
    live.hint = this.hint(m, gates[this.at]!);
  }

  private hint(m: Moment, gate: number): string | null {
    if (this.astray > TRAIL.astray) return 'You have left the trail. Press {reset} to get back on it.';
    const name = this.at < this.spec.checkpoints.length ? 'checkpoint' : 'finish';
    if (m.s > gate + TRAIL.missed) return `You have missed the ${name}. It is ${Math.max(1, Math.round(((m.s - gate) * FEET) / 50)) * 50} ft behind you.`;
    return m.direction < 0 && m.speed > 1 ? `The other way: the ${name} is behind you.` : null;
  }

  /** Where that is the game knows best: the last place where the vehicle stood well. */
  putBack(): StartSpec | null {
    if (!this.runs) return this.start;
    this.backs++;
    this.seconds += TRAIL.putBack;
    this.last = null;
    return null;
  }

  private end(): void {
    const { seconds, backs, steepest } = this;
    this.over = {
      passed: true, headline: 'Finished', score: 0, seconds, tip: null,
      lines: [
        { what: 'Back on the trail', says: backs ? `${backs} time${backs === 1 ? '' : 's'}` : 'Never', lost: backs * TRAIL.putBack },
        { what: 'Steepest', says: `${Math.round(steepest * DEGREES)}\u00b0`, lost: 0 },
      ],
    };
  }
}
