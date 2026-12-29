/** How long a stretch of road takes, and how fast its bends can be driven. */
import { SCHOOL } from '../config/modes';
import { MPS_TO_MPH } from '../core/math';
import type { RoadPath } from '../map/RoadPath';
import type { Manner } from '../vehicles/Autopilot';
import { planSpeeds } from '../vehicles/speedPlan';

/** Seconds that auto-drive would like to take from one place to another, if it had the road to itself and hills cost nothing. */
export function secondsFor(road: RoadPath, from: number, to: number, manner: Manner): number {
  const direction = to > from ? 1 : -1;
  const speeds = planSpeeds(road, direction, manner);
  let sum = 0;
  for (let s = from; (to - s) * direction > 0; s += direction * road.spacing) sum += road.spacing / Math.max(3, speeds[Math.round(s / road.spacing)]!);
  return sum;
}

export interface Bend {
  /** Where it begins and ends, in the order in which one comes to it, metres along the route. */
  from: number; to: number;
  side: 'left' | 'right';
  /** The speed on its yellow plate. */
  mph: number;
}

/** The bends between two places that are tight enough for a yellow plate, as somebody meets them who drives that way. */
export function bendsBetween(road: RoadPath, from: number, to: number): Bend[] {
  const { radius, turns, pulls } = SCHOOL.bends;
  const direction = to > from ? 1 : -1;
  const out: Bend[] = [];
  let run: { from: number; to: number; turned: number; tightest: number } | null = null;
  const end = (): void => {
    if (run && Math.abs(run.turned) > turns) {
      const mph = Math.max(15, Math.floor((Math.sqrt(pulls / run.tightest) * MPS_TO_MPH) / 5) * 5);
      out.push({ from: run.from, to: run.to, side: run.turned * direction > 0 ? 'right' : 'left', mph });
    }
    run = null;
  };
  for (let s = from; (to - s) * direction > 0; s += direction * road.spacing) {
    // evened out over a car's length or two
    let k = 0;
    for (const aside of [-8, -4, 0, 4, 8]) k += road.at(s + aside).curvature / 5;
    if (Math.abs(k) < 1 / radius || (run && Math.sign(run.turned) !== Math.sign(k))) end();
    if (Math.abs(k) < 1 / radius) continue;
    run ??= { from: s, to: s, turned: 0, tightest: 0 };
    run.to = s;
    run.turned += k * road.spacing;
    run.tightest = Math.max(run.tightest, Math.abs(k));
  }
  end();
  return out;
}
