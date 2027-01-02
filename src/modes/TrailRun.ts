/**
 * A trail against the clock: from its first sign past every checkpoint to the last one. Nothing costs points there, but being put back on the trail costs time. Whoever turns into a trail in Free Drive gets
 * the same clock without having asked for it. So that run ends without a word when he leaves the trail, or turns around.
 */
import { TRAIL } from '../config/modes';
import { M_TO_FT } from '../core/math';
import type { Byway } from '../map/Byway';
import type { VehicleId } from '../vehicles/catalog';
import { clock } from './Delivery';
import type { Live, Moment, Session, Spot, StartSpec, TrailLive, TrailSpec } from './types';

const DEGREES = 180 / Math.PI;
/** Slower than this nobody drives on or back, metres per second: he lies where he has fallen. */
const DRIVES = 1;

export class TrailRun implements Session {
  readonly mode = 'offroad';
  readonly id: string;
  readonly title: string;
  readonly start: StartSpec;
  readonly cones: readonly Spot[] = [];
  readonly news: string[] = [];
  readonly live: Live & { trail: TrailLive };
  over: Session['over'] = null;
  left = false;
  /** The checkpoints, and behind them the finish. */
  private readonly gates: readonly number[];
  private at = 0;
  private seconds = 0;
  private backs = 0;
  private astray = 0;
  private steepest = 0;
  /** Where he was in the last frame, and the furthest that he has come, metres along the trail. */
  private last: number | null = null;
  private furthest = 0;

  constructor(private readonly spec: TrailSpec, readonly road: Byway, readonly vehicle: VehicleId, best: number | null, readonly joined = false) {
    this.id = spec.id;
    this.title = road.name;
    this.start = { ...spec.stop, direction: 1, byway: road.id, toward: spec.from };
    this.gates = [...spec.checkpoints.map(({ s }) => s), spec.to];
    this.live = {
      next: road.name, metres: spec.from, left: null, score: 100, hint: null,
      trail: { difficulty: road.level ?? 'easy', runs: false, at: 0, of: spec.checkpoints.length, seconds: 0, best },
    };
  }

  /** The next gate. */
  get goal(): number {
    return this.live.trail.runs ? this.gates[Math.min(this.at, this.gates.length - 1)]! : this.spec.from;
  }

  update(m: Moment): void {
    if (this.over) return;
    if (this.joined && this.leaves(m)) {
      this.left = true;
      return;
    }
    const { live, gates, spec } = this;
    const last = this.last ?? m.s;
    this.last = m.s;
    const near = this.near(m);
    const passes = (gate: number, beside = near): boolean => beside && last < gate && m.s >= gate && m.s - last < TRAIL.jump;
    if (!live.trail.runs) {
      live.metres = Math.abs(spec.from - m.s);
      live.hint = m.s > spec.from + TRAIL.missed ? 'You have driven past the start. Press {reset} to go back to it.' : 'The clock starts at the sign.';
      if (!passes(spec.from, Math.abs(m.d) < TRAIL.start)) return;
      live.trail.runs = true;
      this.news.push('Go!');
    }
    this.seconds += m.dt;
    this.furthest = Math.max(this.furthest, m.s);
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

  /** On the trail, or so close beside it that a checkpoint counts. */
  private near({ s, d }: Moment): boolean {
    return Math.abs(d) < this.road.edge(s, d) + TRAIL.beside;
  }

  /** Far beside the trail, past the start without having passed it, far beyond a checkpoint that he has left out, or on his way back. Whoever has fallen to another bend of the trail has not driven there. */
  private leaves(m: Moment): boolean {
    const { s, d, direction } = m;
    const { from } = this.spec;
    if (Math.abs(d) > TRAIL.gone || (direction < 0 && s < from)) return true;
    if (!this.live.trail.runs) return s > from + TRAIL.missed;
    return this.near(m) && m.speed > DRIVES && (direction > 0 ? s > this.goal + TRAIL.gone : s < Math.min(this.furthest, this.goal) - TRAIL.gone);
  }

  private hint(m: Moment, gate: number): string | null {
    if (this.astray > TRAIL.astray) return 'You have left the trail. Press {reset} to get back on it.';
    const name = this.at < this.spec.checkpoints.length ? 'checkpoint' : 'finish';
    if (m.s > gate + TRAIL.missed) return `You have missed the ${name}. It is ${Math.max(1, Math.round(((m.s - gate) * M_TO_FT) / 50)) * 50} ft behind you.`;
    return m.direction < 0 && m.speed > DRIVES ? `The other way: the ${name} is behind you.` : null;
  }

  /** Where that is the game knows best: the last place where the vehicle stood well. */
  putBack(): StartSpec | null {
    if (!this.live.trail.runs) return this.joined ? null : this.start;
    this.backs++;
    this.seconds += TRAIL.putBack;
    this.news.push(`Back on the trail: +${TRAIL.putBack} seconds`);
    this.last = null;
    this.furthest = 0; // from there on he may go back as far as he was put back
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
