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
 */
import { PHYSICS } from '../../config/physics';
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
}

/** The curve on one kind of ground. */
interface Curve { c: number; e: number; grip: number; stiffness: number }

export class Tyre {
  private readonly curves: Record<Surface, Curve>;
  private readonly atNominal: number;

  constructor(private readonly n: TyreNumbers) {
    const peak = (n.stiffness.across * Math.tan(n.peakAngle)) / n.grip.across;
    this.atNominal = saturation(1 / n.stiffnessLimit);
    this.curves = Object.fromEntries(Object.entries(PHYSICS.surfaces).map(([name, s]) => {
      const [grip, stiffness] = [Math.max(s.grip, 0.01), Math.max(s.stiffness, 0.01)]; // nothing is without friction
      return [name, { ...shape(s.slide > 0.995 ? 1 : s.slide * (n.sliding ?? 1), peak, (n.stiffness.along * stiffness) / (n.grip.along * grip)), grip, stiffness }];
    })) as Record<Surface, Curve>;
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

  /** Share of the most possible force at a slip of `s`, and how steeply it still rises there. */
  curve(s: number, on: Surface, out: { force: number; slope: number }): void {
    bend(s, this.curves[on], out);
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
