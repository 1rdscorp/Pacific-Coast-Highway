/**
 * The lamps of traffic, as one sees them and as they light the road. The lenses themselves glow in the picture of the vehicles (trafficMaterial.ts). Here go the points of light and the glare of all lamps that
 * face the eye, and the light that headlights and rear lamps throw on the world: that of the nearest ones only, because each of them costs time in every pixel of a night. Whoever joins the nearest or leaves
 * them has their light come and go softly.
 *
 * Nothing here is made anew from frame to frame: what is handed to the lamps of the world is taken from lists that only grow.
 */
import * as THREE from 'three';
import { TRAFFIC_MODELS } from '../../config/trafficModels';
import { lerp, smoothstep } from '../../core/math';
import { brightnessOf, candelaOf, DAYTIME, isSignal, type LampKind, signalCandela } from '../../vehicles/BodyLamps';
import type { ViewInfo, WorldContext } from '../../world/context';
import { HEADLIGHT, type SeenLamp } from '../../world/light/LampList';
import { CLEAR, type Glow, type HeadlightPair, LAMP_COLOURS, LENS_COLOURS, LENS_NARROW, NARROW, NARROW_ASIDE, REACH, SOFT } from '../../world/light/Lamps';
import type { TrafficVehicle } from '../types';
import type { TrafficLens } from './lenses';
import { LAMP } from './trafficShape';
import type { Shown } from './TrafficView';

/**
 * Shares of the light of headlights that count for glare. All of an oncoming low beam would be a white ball on a screen, which knows nothing of pupils that close. High beams shall dazzle. And the nearer a
 * lamp comes, the less of it: half of its light at so many metres, headlights and all others. So the glare grows as somebody comes closer, but not without end. In fog the halos of several in a row flow into
 * one: there it is half of it where the air takes away so much light per metre.
 */
const DAZZLES = { low: 0.22, high: 0.6, half: 120, halfOfOthers: 14, fog: 0.007 };
/** Beyond so many metres the two headlights of a vehicle count as one, small marker lamps are left out, and nothing is seen at all. */
const FAR = { asOne: 400, marker: 450, nothing: 2500 };
/**
 * By day lamps show little more than their lenses, and only up to so many metres, where the setting has glare by day at all. But brake lamps and turn signals are there to be noticed, and so are headlights and
 * tail lamps that are lit by day because of fog or rain: on every quality they have their point of light up to the second number. Without it a lens that is less than a pixel high would blink while it falls
 * between the pixels. In fog lamps are the first thing that one sees of a car. In full daylight those points are so many times brighter than they are in truth (BRIGHTER), or nobody would notice them on a
 * screen.
 */
const BY_DAY = { others: 60, noticed: 250 };
const BRIGHTER: Partial<Record<LampKind, number>> = { brakelight: 2.5, indicator_left: 2.5, indicator_right: 2.5, headlight: 2.5, taillight: 8 };
/** Until it is almost dark, eyes are not dazzled by headlights: how fast that begins as `Lamps.dark` grows. */
const DAZZLED_EARLY = 4;
/** Headlights that are lit further than this are switched on, and do not only run by day. The list of what is lit keeps its numbers a little rounded. */
const RUNS = DAYTIME + 0.01;
/** Headlights light the road for the camera if they are no further from it than this, metres; what is behind it counts as so many times further away. */
const BEAMS = { reach: 260, behind: 1.8 };
/** Seconds in which their light comes and goes. */
const COMES = 0.6;
/** Brake and tail lamps light the road up to where the first number begins to fade and the second one ends, metres. */
const GLOWS = [35, 60] as const;

type Glowing = 'brakelight' | 'taillight' | 'reverselight' | 'ahead' | 'back';
const KINDS: readonly LampKind[] = ['headlight', 'taillight', 'markerlight', 'brakelight', 'reverselight', 'indicator_left', 'indicator_right'];

/** Things of one kind that are used again in every frame. */
class Pool<T> {
  private used = 0;
  private readonly all: T[] = [];
  constructor(private readonly make: () => T) {}
  next(): T {
    return (this.all[this.used++] ??= this.make());
  }
  empty(): void {
    this.used = 0;
  }
}

export class TrafficLamps {
  private readonly seen = new Pool<SeenLamp>(() => ({ at: new THREE.Vector3(), facing: new THREE.Vector3(), narrow: 0, candela: 0, colour: LAMP_COLOURS.white, half: 0, soft: 0 }));
  private readonly pairs = new Pool<HeadlightPair>(() => ({ middle: new THREE.Vector3(), aside: new THREE.Vector3(), ahead: new THREE.Vector3(), half: 0, lit: 0, high: 0, colour: LAMP_COLOURS.white }));
  private readonly glows = new Pool<Glow>(() => ({
    from: new THREE.Vector3(), to: new THREE.Vector3(), facing: new THREE.Vector3(), narrow: 0, clear: CLEAR, reach: 0, candela: 0, colour: LAMP_COLOURS.red,
  }));
  private readonly brightness = Object.fromEntries(KINDS.map((kind) => [kind, 0])) as Record<LampKind, number>;
  /** So many times brighter than in truth its point of light is now. */
  private readonly brighter = Object.fromEntries(KINDS.map((kind) => [kind, 1])) as Record<LampKind, number>;
  /** How far away those are whose headlights light the road, the nearest first: of this frame, and the last of them in the frame before. */
  private readonly nearest: Float32Array;
  private last = 0;
  private eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private dt = 0;
  /** What is left of the glare in the air of this moment, 0 to 1, and how far it is day for eyes that look into headlights: 1 by day, 0 long before it is night. */
  private clear = 1;
  private day = 1;

  constructor(private readonly ctx: WorldContext) {
    this.nearest = new Float32Array(ctx.graphics.traffic.beams).fill(Infinity);
  }

  begin({ camera, dt }: ViewInfo): void {
    const unit = this.ctx.atmosphere.units(1);
    const { dark } = this.ctx.lamps;
    this.day = (1 - dark) ** DAZZLED_EARLY;
    for (const kind of KINDS) {
      this.brightness[kind] = brightnessOf(kind, unit);
      this.brighter[kind] = lerp(1, BRIGHTER[kind] ?? 1, warns(kind) ? 1 - dark : this.day);
    }
    this.last = this.nearest.at(-1)!;
    this.nearest.fill(Infinity);
    this.eye.copy(camera.position);
    camera.getWorldDirection(this.look);
    this.dt = dt;
    this.clear = DAZZLES.fog / (DAZZLES.fog + this.ctx.conditions.loss(camera.position.y));
    for (const pool of [this.seen, this.pairs, this.glows]) pool.empty();
  }

  /** How bright the lens of a lit lamp of this kind is painted now. */
  bright(kind: LampKind): number {
    return this.brightness[kind];
  }

  /** Everything that is lit on a vehicle, which stands at this place in the scene and is turned like that. */
  shine(v: TrafficVehicle, s: Shown, at: THREE.Vector3, turn: THREE.Matrix4): void {
    const { lamps, graphics } = this.ctx;
    this.beams(v, s, at, turn);
    if (s.far > FAR.nothing) return;
    const dark = lamps.dark > 0;
    let one: SeenLamp | null = null; // all headlights together, in the middle, and what a whole one of them gives
    let whole = 0;
    for (const lens of s.look.lenses) {
      const { kind, lamp } = lens;
      const lit = s.lit[lamp]!;
      if (lit <= 0 || (kind === 'markerlight' && s.far > FAR.marker)) continue;
      const ahead = kind === 'headlight';
      const beam = ahead && lit > RUNS;
      if (!dark && s.far > (warns(kind) || beam || kind === 'taillight' ? BY_DAY.noticed : graphics.glare.byDay ? BY_DAY.others : 0)) continue;
      const asOne = ahead && s.far > FAR.asOne;
      if (one && asOne) {
        one.candela += lens.share * whole;
        continue;
      }
      const seen = this.lens(lens, v, s, at, turn, beam);
      if (toEye.copy(this.eye).sub(seen.at).dot(seen.facing) <= 0) continue;
      const high = v.lights === 'high';
      const given = v.presence * lit * (beam ? 1 : candelaOf(kind) * (isSignal(kind) ? SOFT.share : 1));
      const day = beam ? this.day : 0; // lamps that only run by day may stay as faint as they are
      const dazzles = ahead ? lerp(DAZZLES[high ? 'high' : 'low'] * this.clear, 1, day) : 1;
      const half = ahead ? lerp(DAZZLES.half, DAZZLES.halfOfOthers, day) : DAZZLES.halfOfOthers;
      const light = (given * dazzles * (ahead && !beam ? 1 : this.brighter[kind]) * s.far) / (s.far + half);
      seen.candela = lens.share * light;
      if (asOne) {
        one = seen;
        whole = light;
        this.place(lens, v, s, at, turn, seen.at, 0);
      }
      seen.narrow = beam ? HEADLIGHT - Number(high) : lens.way === 'aside' ? NARROW_ASIDE : LENS_NARROW[kind];
      seen.half = lens.half;
      seen.soft = isSignal(kind) ? SOFT.half : 0;
      seen.colour = kind === 'markerlight' && lens.facing.z < 0 ? LAMP_COLOURS.red : LENS_COLOURS[kind];
      lamps.see(seen, true);
    }
  }

  private lens(lens: TrafficLens, v: TrafficVehicle, s: Shown, at: THREE.Vector3, turn: THREE.Matrix4, beam: boolean): SeenLamp {
    const seen = this.seen.next();
    this.place(lens, v, s, at, turn, seen.at);
    seen.facing.copy(beam ? AHEAD : lens.facing).transformDirection(turn);
    return seen;
  }

  /** Where a lens is in the scene. With `aside` 0 it is moved to the middle of the vehicle. */
  private place({ at: { x, y, z } }: TrafficLens, v: TrafficVehicle, { look: { stretch, forward } }: Shown, at: THREE.Vector3, turn: THREE.Matrix4, into: THREE.Vector3, aside = 1): THREE.Vector3 {
    into.set(aside * x * stretch[0], y * stretch[1], z * stretch[2] + forward);
    if (v.model === 'motorcycle') into.applyAxisAngle(AHEAD, v.roll);
    return into.applyMatrix4(turn).add(at);
  }

  /** The light on the road. */
  private beams(v: TrafficVehicle, s: Shown, at: THREE.Vector3, turn: THREE.Matrix4): void {
    const { lamps: world } = this.ctx;
    const { head, tail, ahead, length, redSignals } = TRAFFIC_MODELS[v.model];
    const lit = s.lit[LAMP.headlight]! > RUNS ? s.lit[LAMP.headlight]! : 0;
    const before = toEye.copy(at).sub(this.eye).dot(this.look) > 0;
    const away = lit > 0 && s.far < BEAMS.reach ? s.far * (before ? 1 : BEAMS.behind) : Infinity;
    this.rank(away);
    s.beam += Math.max(-this.dt / COMES, Math.min(this.dt / COMES, Number(away <= this.last && away < Infinity) - s.beam));
    if (!world.shining) return;
    if (s.beam > 0 && lit > 0) {
      const pair = this.pairs.next();
      pair.middle.set(0, head.up, ahead).applyMatrix4(turn).add(at);
      pair.aside.set(-1, 0, 0).transformDirection(turn);
      pair.ahead.copy(AHEAD).transformDirection(turn);
      pair.half = Math.max(head.out, 0.05);
      pair.lit = lit * s.beam * v.presence;
      pair.high = Number(v.lights === 'high');
      world.addPair(pair);
    }
    if (s.far > GLOWS[1]) return;
    const near = v.presence * (1 - smoothstep(GLOWS[0], GLOWS[1], s.far));
    const back = ahead - length;
    const left = s.lit[LAMP.brakeLeft]!;
    const right = s.lit[LAMP.brakeRight]!;
    const lamps = left + right;
    // one that flashes by itself lights its own side
    if (lamps > 0) this.glow(at, turn, 'brakelight', tail.up, (left > 0 ? 1 : -1) * tail.out, (right > 0 ? -1 : 1) * tail.out, back, lamps * near);
    else if (s.lit[LAMP.taillight]! > 0) this.glow(at, turn, 'taillight', tail.up, tail.out, -tail.out, back, 2 * s.lit[LAMP.taillight]! * near);
    if (s.lit[LAMP.reverselight]! > 0) this.glow(at, turn, 'reverselight', tail.up, tail.out, -tail.out, back, 2 * s.lit[LAMP.reverselight]! * near);
    const signals = s.lit[LAMP.signalLeft]! + s.lit[LAMP.signalRight]!;
    if (signals <= 0) return;
    // hazard lights on both sides count as one
    const from = s.lit[LAMP.signalLeft]! > 0 ? 1 : -1;
    const to = s.lit[LAMP.signalRight]! > 0 ? -1 : 1;
    this.glow(at, turn, 'ahead', head.up, from * head.out, to * head.out, ahead, signals * near);
    if (!redSignals) this.glow(at, turn, 'back', tail.up, from * tail.out, to * tail.out, back, signals * near); // or that is its brake lamp
  }

  /** The light of one lamp or of two at the same height on the road ahead or behind: `ahead` and `back` are turn signals. */
  private glow(at: THREE.Vector3, turn: THREE.Matrix4, kind: Glowing, up: number, from: number, to: number, z: number, lamps: number): void {
    const glow = this.glows.next();
    const signal = kind === 'ahead' || kind === 'back';
    glow.from.set(from, up, z).applyMatrix4(turn).add(at);
    glow.to.set(to, up, z).applyMatrix4(turn).add(at);
    glow.facing.set(0, 0, kind === 'ahead' ? 1 : -1).transformDirection(turn);
    glow.narrow = signal ? NARROW.signal : NARROW[kind];
    glow.reach = signal ? REACH.signal : REACH[kind];
    glow.candela = lamps * (signal ? signalCandela(kind) : candelaOf(kind));
    glow.colour = signal ? LAMP_COLOURS.signal : kind === 'reverselight' ? LAMP_COLOURS.white : LAMP_COLOURS.red;
    this.ctx.lamps.addGlow(glow);
  }

  /** Puts a distance among the nearest. */
  private rank(away: number): void {
    const { nearest } = this;
    if (away >= nearest[nearest.length - 1]!) return;
    let k = nearest.length - 1;
    for (; k > 0 && nearest[k - 1]! > away; k--) nearest[k] = nearest[k - 1]!;
    nearest[k] = away;
  }
}

/** Whether a lamp is there to tell others what its driver does. */
const warns = (kind: LampKind): boolean => kind === 'brakelight' || isSignal(kind);

const AHEAD = new THREE.Vector3(0, 0, 1);
const toEye = new THREE.Vector3();
