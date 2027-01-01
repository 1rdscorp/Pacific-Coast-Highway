/**
 * How a tyre turns slip into force.
 *
 * Rubber only pulls while it creeps against the road: a tyre in a bend points a few degrees away from where it is going
 * (slip angle), a braked one turns a little slower than it rolls (slip). The force first rises in step with the slip, then
 * bends over to a peak and falls again when the whole contact patch slides. The curve is the "Magic Formula" shape that
 * tyre makers fit to their measurements. Slip both ways at once shares one budget of grip: brake hard in a bend and there is
 * less left for turning.
 *
 * Slip is used here as a plain number: 1 is the slip at which a tyre that never bent over would reach its limit, so the
 * same curve serves both directions, every load and every surface.
 *
 * On a wet road rubber holds less, and still less once it slides: that is a second curve. Water that stands on the road pushes the tyre up besides, the harder
 * the faster it comes, until it floats.
 */
import { PHYSICS } from '../../config/physics';
import { lerp } from '../../core/math';
import type { Surface } from '../../map/types';
import { table } from './Engine';

export interface TyreNumbers {
  /** Friction coefficient at the peak of the curve, sideways and lengthways, at `nominalLoad` on clean dry asphalt. */
  grip: { across: number; along: number };
  nominalLoad: number;
  /** Share of each lost for every extra `nominalLoad`. */
  loadSensitivity: { across: number; along: number };
  /** Force per radian of slip angle, and per unit of slip, for each newton of load. */
  stiffness: { across: number; along: number };
  /** Load, in nominal loads, at which the cornering stiffness is greatest. */
  stiffnessLimit: number;
  /** Slip angle at the peak, radians. */
  peakAngle: number;
  /** How well it still holds when it slides, against a car's tyre: that is 1. */
  sliding?: number;
  /** Depth of its tread, millimetres, and the speed at which it floats in water as deep as that while it carries `nominalLoad`, m/s. */
  tread: number;
  floats: number;
  /** How much better or worse it holds than a car's tyre, by the kind of ground. What is not named is 1. */
  suits?: Partial<Record<Surface, number>>;
  /** For tyres that are let down for loose ground: what the air in them changes. */
  air?: AirNumbers;
}

export interface AirNumbers {
  /** They roll so much harder than a car's on firm ground: a share of the load. */
  harder: number;
  /** With half the air the footprint is longer, and the tyre rolls harder on firm ground: to the power of this. And it answers the steering less directly, to the power of the other. */
  longer: number;
  stiffness: number;
  /** It holds on better by this share of the air that has been let out. What is not named is 0. */
  grip: Partial<Record<Surface, number>>;
  /** Share of the load with which ground that gives way holds it back: [psi, share]. What is not named does not. */
  sinks: Partial<Record<Surface, [number, number][]>>;
}

/** What water does to a tyre at the moment, compared with dry ground. */
export interface Wetted {
  /** How much of the way to the grip of a wet road has been gone, 0 to 1. */
  wet: number;
  /** What is left of the most force: on this road without its puddles, and with the water that stands here. */
  damp: number;
  grip: number;
  /** What is left of its stiffness. */
  stiffness: number;
  /** How much slip it takes until it holds best. On a wet road that comes sooner. */
  best: number;
  /** Share of the tyre that the water has lifted off the road. */
  lifted: number;
}
/** On a dry road. */
export const dry = (): Wetted => ({ wet: 0, damp: 1, grip: 1, stiffness: 1, best: 1, lifted: 0 });

/** The curve on one kind of ground. */
interface Curve { c: number; e: number; grip: number; stiffness: number }

const WATER = PHYSICS.water;
const SURFACES = Object.keys(PHYSICS.surfaces) as Surface[];
/** Where a tyre does not sink in, it is only kneaded: the harder the less air there is in it. */
const FIRM = new Set<Surface>(['asphalt', 'concrete', 'packed', 'rock']);
/** Ground on which water stays and gets under a tyre. Between loose stones it runs away. */
export const isSealed = (on: Surface): boolean => on === 'asphalt' || on === 'concrete';

export class Tyre {
  private readonly curves: Record<Surface, Curve>;
  private readonly wetCurves: Record<Surface, Curve>;
  private readonly atNominal: number;
  /** With the air that is in it, on each kind of ground: how well it holds and how directly it answers, compared with a car's tyre on dry asphalt, and how hard it rolls. */
  private readonly grips: Record<Surface, number>;
  private readonly answers: Record<Surface, number>;
  private readonly rolls: Record<Surface, number>;
  private readonly sinking: Record<Surface, number>;
  private floats: number;
  /** How much longer its footprint is than with the air for the road. */
  longer = 1;

  constructor(private readonly n: TyreNumbers) {
    const peak = (n.stiffness.across * Math.tan(n.peakAngle)) / n.grip.across;
    this.atNominal = saturation(1 / n.stiffnessLimit);
    const curves = (wet: boolean) => Object.fromEntries(Object.entries(PHYSICS.surfaces).map(([name, s]) => {
      const [grip, stiffness] = [Math.max(s.grip * (n.suits?.[name as Surface] ?? 1) * (wet ? s.wet.grip : 1), 0.01), Math.max(s.stiffness * (wet ? WATER.stiffness : 1), 0.01)]; // nothing is without friction
      const slide = s.slide * (wet ? s.wet.slide : 1);
      return [name, { ...shape(slide > 0.995 ? 1 : slide * (n.sliding ?? 1), peak, (n.stiffness.along * stiffness) / (n.grip.along * grip)), grip, stiffness }];
    })) as Record<Surface, Curve>;
    this.curves = curves(false);
    this.wetCurves = curves(true);
    const each = (of: (on: Surface) => number) => Object.fromEntries(SURFACES.map((on) => [on, of(on)])) as Record<Surface, number>;
    this.grips = each((on) => this.curves[on].grip);
    this.answers = each((on) => this.curves[on].stiffness);
    this.rolls = each((on) => PHYSICS.surfaces[on].rolling);
    this.sinking = each(() => 0);
    this.floats = n.floats;
  }

  /** Lets air out or in: pounds per square inch, and what belongs in it on the road. */
  fill(psi: number, road: number): void {
    const { air, floats } = this.n;
    if (!air) return;
    const share = psi / road;
    this.longer = share ** -air.longer;
    this.floats = floats * Math.sqrt(share);
    for (const on of SURFACES) {
      const sinks = air.sinks[on];
      this.grips[on] = this.curves[on].grip * (1 + (air.grip[on] ?? 0) * (1 - share));
      this.answers[on] = this.curves[on].stiffness * share ** air.stiffness;
      this.sinking[on] = sinks ? table(sinks, psi) : 0;
      this.rolls[on] = sinks || FIRM.has(on) ? (PHYSICS.surfaces[sinks ? 'packed' : on].rolling + air.harder) * this.longer : PHYSICS.surfaces[on].rolling;
    }
  }

  /** How well it holds on this ground, compared with a car's tyre on dry asphalt. */
  on(surface: Surface): number { return this.grips[surface]; }
  /** What holds it back: as a torque, like any tyre that is kneaded as it rolls, and as a push against it, where it has sunk in. Shares of the load. */
  rolling(surface: Surface): number { return this.rolls[surface]; }
  sinks(surface: Surface): number { return this.sinking[surface]; }

  /** What water does to a tyre that carries `load` newtons and rolls at `speed`, on ground that is `wet` (0 to 1) and has `depth` mm of water standing on it. */
  wetted(load: number, on: Surface, speed: number, wet: number, depth: number, out: Wetted): void {
    const sealed = isSealed(on);
    const v = Math.abs(speed);
    const share = Math.min(1, wet / WATER.soon);
    out.wet = share;
    out.damp = 1 - share * (1 - PHYSICS.surfaces[on].wet.grip + (sealed ? WATER.perSpeed * v : 0));
    out.lifted = 0;
    if (sealed && depth > 0) {
      const { nominalLoad, tread } = this.n;
      const all = this.floats * Math.max(load / nominalLoad, 0.05) ** WATER.load * Math.max(1, (tread + WATER.texture) / depth) ** WATER.tread;
      out.lifted = Math.min(1, (WATER.film * depth) / (depth + WATER.from) + (v / all) ** 2);
    }
    const stiff = 1 - share * (1 - WATER.stiffness);
    out.best = out.damp / stiff;
    out.grip = Math.max(WATER.least, out.damp * (1 - out.lifted));
    out.stiffness = Math.max(WATER.least, stiff * (1 - out.lifted));
  }

  /** Most sideways and lengthways force, newtons. A tyre that carries more holds more, but not in proportion. */
  mostAcross(load: number, on: Surface): number { return this.most('across', load, on); }
  mostAlong(load: number, on: Surface): number { return this.most('along', load, on); }

  private most(way: 'across' | 'along', load: number, on: Surface): number {
    const { grip, loadSensitivity, nominalLoad } = this.n;
    return grip[way] * Math.max(0.4, 1 - loadSensitivity[way] * (load / nominalLoad - 1)) * this.grips[on] * load;
  }

  /** Sideways force per radian of slip angle. */
  stiffAcross(load: number, on: Surface): number {
    const { nominalLoad, stiffnessLimit, stiffness } = this.n;
    return (stiffness.across * nominalLoad * saturation(load / (nominalLoad * stiffnessLimit)) * this.answers[on]) / this.atNominal;
  }

  /** Lengthways force per unit of slip. */
  stiffAlong(load: number, on: Surface): number { return this.n.stiffness.along * load * this.curves[on].stiffness; }

  /** Share of the most possible force at a slip of `s`, and how steeply it still rises there. `wet` is that of `wetted`. */
  curve(s: number, on: Surface, out: { force: number; slope: number }, wet = 0): void {
    bend(s, this.curves[on], out);
    if (wet <= 0) return;
    const { force, slope } = out;
    bend(s, this.wetCurves[on], out);
    out.force = lerp(force, out.force, wet);
    out.slope = lerp(slope, out.slope, wet);
  }
}

function bend(s: number, { c, e }: { c: number; e: number }, out: { force: number; slope: number }): void {
  const b = s / c;
  const bent = Math.atan(b);
  const x = b - e * (b - bent);
  const angle = c * Math.atan(x);
  out.force = Math.sin(angle);
  out.slope = (Math.cos(angle) / (1 + x * x)) * (1 - e + e / (1 + b * b));
}

/** Rises from 0 to 1 where `x` is 1, and falls again beyond that. */
const saturation = (x: number): number => Math.sin(2 * Math.atan(x));

/**
 * Bends the curve so that it peaks at a slip of `peak` and has come down to `slide` of that at a slip of `locked`, which is a
 * wheel that does not turn at all. Loose ground has no peak: slide = 1.
 */
function shape(slide: number, peak: number, locked: number): { c: number; e: number } {
  if (slide > 0.995) return { c: 1, e: 0 };
  // `end` is where the curve would end up at last, somewhat below `slide`
  let [low, high] = [0, slide];
  const curve = { c: 1, e: 0 };
  const there = { force: 0, slope: 0 };
  for (let k = 0; k < 40; k++) {
    const end = (low + high) / 2;
    curve.c = 2 - (2 / Math.PI) * Math.asin(end);
    const b = peak / curve.c;
    curve.e = (b - Math.tan(Math.PI / (2 * curve.c))) / (b - Math.atan(b));
    bend(locked, curve, there);
    if (there.force > slide) high = end;
    else low = end;
  }
  return curve;
}
