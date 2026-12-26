/**
 * Where guardrails stand. Plain maths without Three.js, so the picture and the physics can share one line:
 *
 *   for (const span of railSpans(features)) buildSomethingAlong(railLine(road, span));
 */
import { lerp, smoothstep } from '../../core/math';
import type { RoadPath, RoadPoint } from '../../map/RoadPath';
import type { Features, GuardrailSpan } from '../../map/types';
import { besideRoad } from '../../map/vergeShape';

export const RAIL = {
  /** Gap between the outer edge of the gravel and the face of the rail, metres. */
  setback: 0.3,
  /** Top of the rail above the ground at its face (31 inches). */
  top: 0.79,
  /** Length of one steel panel, joint to joint (12 ft 6 in). Two posts carry each panel. */
  panel: 3.81,
  /** A rail that stops this close to a bridge is carried on to meet it. */
  bridgeReach: 8,
  /** The line is averaged over this distance each way, so it sweeps past small bumps in the shoulder. */
  smoothing: 5,
  /**
   * At a bridge the rail swings over in this distance to lie against the traffic side of the concrete end post,
   * this far outside the kerb. It stops a little short of the deck and the bolted shoe covers the rest.
   */
  swing: 18,
  bridgeGap: 0.12,
  shoe: 0.55,
  /** Height of the hollow in the middle of the steel, metres. */
  middle: 0.634,
  /** Reflectors sit in that hollow, so many panels apart: closer together in bends with less than this radius, metres. */
  reflectors: { bend: 4, straight: 8, radius: 700 },
};

export type RailEnd = 'terminal' | 'bridge';

export interface RailSpan extends GuardrailSpan {
  /** What the rail finishes in at s0 and at s1: a crash terminal, or a shoe bolted to a bridge. */
  ends: [RailEnd, RailEnd];
}

/** Map position, distance along the road and distance from its centre line. */
export interface RailPoint { x: number; y: number; z: number; s: number; d: number }

/** The guardrails of a section with their ends sorted out. */
export function railSpans(features: Pick<Features, 'guardrails' | 'bridges'>): RailSpan[] {
  return features.guardrails.map((g) => {
    const before = features.bridges.find((b) => Math.abs(g.s0 - b.s1) <= RAIL.bridgeReach);
    const after = features.bridges.find((b) => Math.abs(g.s1 - b.s0) <= RAIL.bridgeReach);
    let s0 = before ? before.s1 + RAIL.shoe : g.s0;
    let s1 = after ? after.s0 - RAIL.shoe : g.s1;
    // a rail fixed to a bridge is a whole number of panels long, so its free end moves a little to suit
    const whole = Math.max(1, Math.round((s1 - s0) / RAIL.panel)) * RAIL.panel;
    if (before && !after) s1 = s0 + whole;
    if (after && !before) s0 = s1 - whole;
    return { side: g.side, s0, s1, ends: [before ? 'bridge' : 'terminal', after ? 'bridge' : 'terminal'] };
  });
}

/**
 * Points on the face the traffic sees, at ground level, in order of increasing s. The steel fills the band from
 * RAIL.top - 0.31 to RAIL.top above them. Points are evenly spaced half a panel apart (about 1.9 m), so every
 * second one, starting with the first, is a joint between two panels.
 */
export function railLine(road: RoadPath, span: RailSpan): RailPoint[] {
  const sign = span.side === 'l' ? -1 : 1;
  const p = {} as RoadPoint;
  const bridges = [...(span.ends[0] === 'bridge' ? [span.s0] : []), ...(span.ends[1] === 'bridge' ? [span.s1] : [])]
    .map((s) => ({ s, d: road.edge(s + (s === span.s0 ? -1 : 1) * RAIL.shoe, sign) + RAIL.bridgeGap }));
  const pointAt = (s: number): RailPoint => {
    let d = 0;
    let y = 0;
    let total = 0;
    for (let k = -SAMPLES; k <= SAMPLES; k++) {
      const weight = SAMPLES + 1 - Math.abs(k);
      const at = s + (k / SAMPLES) * RAIL.smoothing;
      d += weight * (road.edge(at, sign) + RAIL.setback);
      y += weight * besideRoad(road, at, sign, RAIL.setback);
      total += weight;
    }
    d /= total;
    y /= total;
    for (const b of bridges) {
      const t = smoothstep(RAIL.swing, 0, Math.abs(s - b.s));
      d = lerp(d, b.d, t);
      y = lerp(y, road.height(s, sign * Math.min(d, road.edge(s, sign))), t);
    }
    road.at(s, p);
    return { x: p.x - p.tz * d * sign, y, z: p.z + p.tx * d * sign, s, d };
  };

  // walk along the line to learn its true length, which differs from the road's on bends
  const steps = Math.max(1, Math.ceil((span.s1 - span.s0) / STEP));
  const length = [0];
  let last = pointAt(span.s0);
  for (let k = 1; k <= steps; k++) {
    const next = pointAt(span.s0 + ((span.s1 - span.s0) * k) / steps);
    length.push(length[k - 1]! + Math.hypot(next.x - last.x, next.y - last.y, next.z - last.z));
    last = next;
  }
  const halves = 2 * Math.max(1, Math.round(length[steps]! / RAIL.panel));
  const out: RailPoint[] = [];
  let k = 0;
  for (let j = 0; j <= halves; j++) {
    const want = (length[steps]! * j) / halves;
    while (k < steps - 1 && length[k + 1]! < want) k++;
    const t = (want - length[k]!) / (length[k + 1]! - length[k]! || 1);
    out.push(pointAt(span.s0 + ((span.s1 - span.s0) * (k + t)) / steps));
  }
  return out;
}

/** The posts of a rail that carry a reflector. Number k is the post half way between the points k and k + 1 of its line. */
export function reflectorSpots(road: RoadPath, line: readonly RailPoint[]): number[] {
  const { bend, straight, radius } = RAIL.reflectors;
  const spots: number[] = [];
  for (let k = 2; k + 3 < line.length;) {
    spots.push(k);
    k += 2 * (Math.abs(road.at(line[k]!.s).curvature) * radius > 1 ? bend : straight);
  }
  return spots;
}

/** Points averaged on each side of the one being worked out, and the step for measuring length, metres. */
const SAMPLES = 3;
const STEP = 2;
