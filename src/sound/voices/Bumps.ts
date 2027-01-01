/**
 * What wheels run over: the joints of the bridges, one axle after the other; the dents under the yellow lines that wake up whoever drifts across; and off the road, whatever lies there. Every wheel of a 4x4 feels
 * the rocks and ruts of a trail by itself, so there it thumps when one of them comes down, and not by chance.
 */
import { LANDS } from '../../config/trailSounds';
import { JOINTS, ROUGH, STRIP, TIRES } from '../../config/voices';
import { clamp, lerp, random } from '../../core/math';
import type { Vehicle } from '../../vehicles/Vehicle';
import { LOOK } from '../../world/road/roadLook';
import { gainOf, insideTyres, outsideTyres, type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot, type Shot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { kindOf, levelOf, lineOf, mph, own, ownOf } from './own';

/** An axle that has moved further than this in one frame has been put somewhere else, metres. */
const JUMPS = 6;
/** Slower than this nothing thumps, mph. */
const CREEPS = 2;
/** So far before and behind a bridge its joints may be under some axle, metres; and a vehicle whose middle is this near to that of the road may have a wheel on the strip there. */
const REACH = 25;
const DRIFTS = 1.5;
/** So far to each side of the middle of the road reach the dents that one sees, metres. */
const DENTS = LOOK.rumble.wide / 2;
/** Joints that are heard in one frame at most: the ends of a bridge and a few slabs under five axles. */
const MOST = 12;

export class Bumps implements Voice {
  private readonly strip: Layer;
  private readonly any = random(17);
  /** Where each tyre was a frame ago, metres along the road. */
  private readonly before: number[] = [];
  /** The joints of this frame: how loud, dBA at the ear, and how long ago, seconds. */
  private readonly hits = Array.from({ length: MOST }, () => ({ level: 0, ago: 0, wide: false }));
  private count = 0;
  /** Metres to the next thump off the road, and how loud that one is, dBA at the ear. */
  private toThump = 0;
  private thump = -Infinity;
  /** The 4x4 whose wheels these are: what each has carried lately, newtons, and how long ago it came down, seconds. */
  private of: Vehicle | null = null;
  private readonly carries = new Float32Array(4);
  private readonly since = new Float32Array(4);
  private level = -Infinity;
  private rate = 1;
  private truck = false;
  private dt = 0;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    this.strip = new Layer(desk.context, desk.buses.road, () => recordings.get('rumble-strip'));
  }

  listen(heard: Heard, dt: number): number {
    const { vehicle: { rolling: tyres, speed }, section: { road, features }, body } = heard;
    this.count = 0;
    this.dt = dt;
    this.truck = kindOf(heard) === 'truck';
    const fast = mph(heard);
    if (heard.vehicle.dash.offroad) this.land(heard);
    else this.shake(heard, fast);
    const here = road.locate(body.x, body.z);
    let bridge = false;
    if (here) for (const { s0, s1 } of features.bridges) bridge ||= here.s > s0 - REACH && here.s < s1 + REACH;
    const drifts = !!here && Math.abs(here.d) < DRIFTS;
    let onStrip = 0;
    for (let k = 0; k < tyres.length; k++) {
      const t = tyres[k]!;
      // the last axle is looked at everywhere, because a trailer cuts the corners
      const at = here && t.touching && (bridge || drifts || k >= tyres.length - 2) ? road.locate(t.x, t.z, 12) : null;
      if (!at) {
        this.before[k] = NaN;
        continue;
      }
      if (t.surface === 'asphalt' && Math.abs(at.d) < DENTS + t.width / 2) onStrip++;
      const was = this.before[k] ?? NaN;
      this.before[k] = at.s;
      if (!bridge || k % 2 || fast < CREEPS || !(Math.abs(at.s - was) < JUMPS)) continue; // both ends of an axle meet a joint together
      for (const { s0, s1 } of features.bridges) {
        if (Math.max(at.s, was) < s0 || Math.min(at.s, was) > s1) continue;
        this.cross(heard, was, at.s, s0, true);
        this.cross(heard, was, at.s, s1, true);
        const slab = Math.ceil(Math.min(was, at.s) / JOINTS.every) * JOINTS.every;
        if (slab > s0 + 1 && slab < s1 - 1) this.cross(heard, was, at.s, slab, false);
      }
    }
    const kind = kindOf(heard);
    const { inside, outside } = TIRES.rumble;
    // that is meant for the wheels of one side
    this.level = onStrip ? own(heard, insideTyres(lineOf(heard), fast) + inside[kind], outsideTyres(lineOf(heard), fast) + outside) + levelOf((2 * onStrip) / tyres.length) : -Infinity;
    this.rate = clamp(Math.abs(speed) / STRIP.speed, 0.2, 4);
    return this.level;
  }

  /** Off the road: rough ground under any wheel makes the whole vehicle thump now and then. */
  private shake(heard: Heard, fast: number): void {
    const { rolling: tyres, speed } = heard.vehicle;
    this.thump = -Infinity;
    let rough = 0;
    for (const t of tyres) if (t.touching) rough = Math.max(rough, ROUGH.inside[t.surface]);
    if (!rough || fast < CREEPS) return;
    this.toThump -= Math.abs(speed) * this.dt;
    if (this.toThump > 0) return;
    this.toThump = lerp(ROUGH.meters[0], ROUGH.meters[1], this.any());
    const level = rough + ROUGH.perTen * Math.log10(fast / 30) - 6 * this.any();
    this.thump = own(heard, level + (this.truck ? JOINTS.truck.inside : 0), level + ROUGH.outside + (this.truck ? JOINTS.truck.outside : 0));
  }

  /** A wheel of a 4x4 comes down on rough ground. */
  private land(heard: Heard): void {
    const { carries, since, dt } = this;
    const { tyres } = heard.vehicle;
    if (heard.vehicle !== this.of) {
      this.of = heard.vehicle;
      for (let k = 0; k < carries.length; k++) carries[k] = tyres[k]!.load;
    }
    const follows = 1 - Math.exp(-dt / LANDS.lately);
    let hardest = 0;
    for (let k = 0; k < carries.length; k++) {
      const { touching, load, surface } = tyres[k]!;
      const now = touching ? load : 0;
      const more = now - carries[k]!;
      carries[k]! += more * follows;
      since[k]! += dt;
      if (more < LANDS.least || since[k]! < LANDS.again || !ROUGH.inside[surface]) continue;
      since[k] = 0;
      hardest = Math.max(hardest, more);
    }
    this.thump = hardest ? ownOf(heard, LANDS.level) + Math.min(LANDS.most, LANDS.perTen * Math.log10(hardest / LANDS.newtons)) : -Infinity;
  }

  /** Whether the way of an axle since the last frame leads over a joint at `s`. */
  private cross(heard: Heard, was: number, is: number, s: number, wide: boolean): void {
    if ((was < s) === (is < s) || this.count >= MOST) return;
    const { inside, outside } = wide ? JOINTS.ends : JOINTS.slabs;
    const heavier = this.truck ? JOINTS.truck : { inside: 0, outside: 0 };
    const faster = JOINTS.perTen * Math.log10(mph(heard) / 55);
    const hit = this.hits[this.count++]!;
    hit.level = own(heard, inside + heavier.inside + faster, outside + heavier.outside + faster);
    hit.ago = this.dt * (1 - (s - was) / (is - was));
    hit.wide = wide;
  }

  sound(ear: Ear): void {
    this.strip.set(ear.loop(this.level), this.rate);
    const deeper = this.truck ? JOINTS.truck.rate : 1;
    if (this.thump > 0) this.hit(ear.loop(this.thump), { rate: lerp(0.75, 1.05, this.any()) * deeper });
    for (let k = 0; k < this.count; k++) {
      const { level, ago, wide } = this.hits[k]!;
      // a frame late, but all by the same time: that keeps the rhythm of the axles when there are few frames
      this.hit(ear.loop(level), { rate: lerp(0.94, 1.08, this.any()) * deeper * (wide ? 1 : 1.25), after: this.dt - ago, ...(wide ? {} : { hold: 0.03, fades: 0.04 }) });
    }
  }

  /** One of the two recordings, and the knock with it. */
  private hit(gain: number, how: Omit<Shot, 'gain'>): void {
    const { desk: { context, buses: { road } }, recordings } = this.context;
    shoot(context, road, recordings.get(this.any() < 0.5 ? 'bump-1' : 'bump-2'), { gain, ...how });
    shoot(context, road, recordings.get('tire-knock'), { gain: gain * gainOf(JOINTS.knock), ...how });
  }

  dispose(): void {
    this.strip.dispose();
  }
}

