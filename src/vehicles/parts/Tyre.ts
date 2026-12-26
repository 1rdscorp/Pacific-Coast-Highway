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
/** Ground on which water stays and gets under a tyre. Between loose stones it runs away. */
export const isSealed = (on: Surface): boolean => on === 'asphalt' || on === 'concrete';

export class Tyre {
  private readonly curves: Record<Surface, Curve>;
  private readonly wetCurves: Record<Surface, Curve>;
  private readonly atNominal: number;

  constructor(private readonly n: TyreNumbers) {
    const peak = (n.stiffness.across * Math.tan(n.peakAngle)) / n.grip.across;
    this.atNominal = saturation(1 / n.stiffnessLimit);
    const curves = (wet: boolean) => Object.fromEntries(Object.entries(PHYSICS.surfaces).map(([name, s]) => {
      const [grip, stiffness] = [Math.max(s.grip * (wet ? s.wet.grip : 1), 0.01), Math.max(s.stiffness * (wet ? WATER.stiffness : 1), 0.01)]; // nothing is without friction
      const slide = s.slide * (wet ? s.wet.slide : 1);
      return [name, { ...shape(slide > 0.995 ? 1 : slide * (n.sliding ?? 1), peak, (n.stiffness.along * stiffness) / (n.grip.along * grip)), grip, stiffness }];
    })) as Record<Surface, Curve>;
    this.curves = curves(false);
    this.wetCurves = curves(true);
  }

  /** What water does to a tyre that carries `load` newtons and rolls at `speed`, on ground that is `wet` (0 to 1) and has `depth` mm of water standing on it. */
  wetted(load: number, on: Surface, speed: number, wet: number, depth: number, out: Wetted): void {
    const sealed = isSealed(on);
    const v = Math.abs(speed);
    const share = Math.min(1, wet / WATER.soon);
    out.wet = share;
    out.damp = 1 - share * (1 - PHYSICS.surfaces[on].wet.grip + (sealed ? WATER.perSpeed * v : 0));
    out.lifted = 0;
    if (sealed && depth > 0) {
      const { nominalLoad, tread, floats } = this.n;
      const all = floats * Math.max(load / nominalLoad, 0.05) ** WATER.load * Math.max(1, (tread + WATER.texture) / depth) ** WATER.tread;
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
    return grip[way] * Math.max(0.4, 1 - loadSensitivity[way] * (load / nominalLoad - 1)) * this.curves[on].grip * load;
  }

  /** Sideways force per radian of slip angle. */
  stiffAcross(load: number, on: Surface): number {
    const { nominalLoad, stiffnessLimit, stiffness } = this.n;
    return (stiffness.across * nominalLoad * saturation(load / (nominalLoad * stiffnessLimit)) * this.curves[on].stiffness) / this.atNominal;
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
