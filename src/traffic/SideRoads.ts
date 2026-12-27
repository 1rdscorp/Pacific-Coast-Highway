/**
 * Small roads that leave the highway: where traffic turns off, and where it comes from. The map only knows the middle of each one (features.json, `sideRoads`). From that the ways through the junction are
 * made: Track.ts.
 */
import { clamp } from '../core/math';
import type { Ground } from '../map/Ground';
import { LONG, type Driver } from './Driver';
import { WAYS, type Highway } from './Highway';
import { MIDDLE, type Lane } from './Lane';
import { STEP, Track } from './Track';

/** On a side road everybody keeps this far to the right of its middle, metres. */
const ASIDE = 0.8;
/** The radius of the way round the corner, and how long before the corner it begins, at least and at most, metres. */
const RADIUS = 8;
const CORNER = [6, 17] as const;
/** Its corners are rounded over so many metres to either side; and a way through a junction that is tighter than this radius is not used by anybody, metres. */
const ROUNDS = 9;
const TIGHTEST = 4.4;
/** The direction in which a side road leaves the highway is measured over so many metres. */
const LEAVES = 12;
/** The two lines cross somewhere between these two places of the side road, metres from the middle of the highway. */
const CROSS = [-12, 20] as const;
/** At the last side road before the end of the map everybody turns off, because the highway is closed there: it is no further from the end than this, metres. */
const LAST = 480;
/** So far before the end one begins to think of that, metres. */
export const CLOSED = 1500;
/** There even longer ones do so whose tails do not come in further than this, metres for a curvature of 1 per metre. */
const TAILS = 8.5;

/** The mouth of a side road: where its ways are so far beside the highway, metres. */
const MOUTH = [3, 14] as const;

type Point = [x: number, z: number];

export class SideRoad {
  /** For each lane the way out of it and the way into it. */
  readonly tracks: Record<1 | -1, { off: Track; on: Track }>;
  /** Who has turned off, and who comes out. There is no room for both at the same time. */
  readonly leaving: Driver[] = [];
  readonly coming: Driver[] = [];
  /** It has been decided whether somebody comes out while the camera is near; and he starts when it is nearer than this, metres. */
  asked = false;
  startsAt = 0;
  /** The direction in which nobody can come from further back, because the highway is closed there: all of them come from this road. Seconds until the next one does. */
  readonly source: 1 | -1 | null;
  rests = 0;

  constructor(readonly side: 1 | -1, points: readonly Point[], road: Highway, ground: Ground) {
    const line = new Middle(rounded(points));
    const both = (lane: Lane) => ({ off: new Track(lane, true, through(lane, line, true), ground), on: new Track(lane, false, through(lane, line, false), ground) });
    this.tracks = { [1]: both(road.south), [-1]: both(road.north) };
    this.source = WAYS.find((way) => this.tracks[way].on.at < LAST && this.opens(road.lane(way))) ?? null;
  }

  /** Whether one can get from it into this lane. */
  opens(lane: Lane): boolean {
    return this.tracks[lane.way].on.radius > TIGHTEST;
  }

  /** On this side of the highway, as seen from the lane: one crosses the other lane to get there. */
  left(lane: Lane): boolean {
    return lane.way !== this.side;
  }

  /** From where to where along this lane it opens on this side of the highway, or null if it is on the other side. */
  mouth(lane: Lane): readonly [from: number, to: number] | null {
    if (this.left(lane)) return null;
    let [from, to] = [Infinity, -Infinity];
    for (const way of WAYS) for (const track of Object.values(this.tracks[way])) {
      for (let m = 0; m < track.length; m += STEP) {
        const x = track.leaves ? track.at + m : track.at - m;
        const beside = Math.abs(track.side(x));
        if (beside > MOUTH[1]) break;
        if (beside < MOUTH[0]) continue;
        const along = x - track.lag(x);
        const here = way === lane.way ? along : lane.length - along;
        from = Math.min(from, here);
        to = Math.max(to, here);
      }
    }
    return [from, to];
  }

  /** Whether this vehicle gets round the corner. */
  takes(c: Driver): boolean {
    return c.long <= LONG || (!c.trailer && c.sweep <= TAILS && this.last(c.lane));
  }

  /** Whoever drives past it in this lane comes to the closed end of the highway. */
  last(lane: Lane): boolean {
    return this.tracks[lane.way].off.at > lane.length - LAST;
  }
}

export class SideRoads {
  readonly all: readonly SideRoad[];
  /** For each lane the last one before the highway is closed. */
  readonly last: Record<1 | -1, SideRoad | null>;

  constructor(road: Highway, ground: Ground | null) {
    this.all = (ground?.section.features.sideRoads ?? []).map(({ side, points }) => new SideRoad(side === 'r' ? 1 : -1, points, road, ground!));
    const last = (lane: Lane) => this.all.find((one) => one.last(lane) && one.tracks[lane.way].off.radius > TIGHTEST) ?? null;
    this.last = { [1]: last(road.south), [-1]: last(road.north) };
  }

  /** The one where one can leave this lane between these two places. */
  next(lane: Lane, from: number, to: number): SideRoad | null {
    for (const road of this.all) {
      const { off } = road.tracks[lane.way];
      if (off.at >= from && off.at < to && off.radius > TIGHTEST) return road;
    }
    return null;
  }

  /** The highway is closed before long, and this driver finds no way out of it: he is too long for the last side road, or has driven past it. */
  trapped(c: Driver): boolean {
    const last = this.last[c.way];
    return !!last && !c.track && c.lane.length - c.x < CLOSED && (!last.takes(c) || c.x > last.tracks[c.way].off.at + c.nose);
  }

  /** This driver has nothing to do with side roads any more. */
  leave(driver: Driver): void {
    const { sideRoad } = driver;
    if (!sideRoad) return;
    for (const list of [sideRoad.leaving, sideRoad.coming]) {
      const k = list.indexOf(driver);
      if (k >= 0) list.splice(k, 1);
    }
    driver.sideRoad = driver.track = null;
    driver.lag = 0;
  }

  clear(): void {
    for (const road of this.all) road.leaving.length = road.coming.length = 0;
  }
}

/** The middle of a side road: a point so many metres from the highway, and which way it goes there. Before its beginning and after its end it is straight. */
class Middle {
  readonly length: number;
  private readonly ends: number[] = [0];
  /** The piece on which the last point was: the next one is mostly close to it. */
  private k = 1;

  constructor(private readonly points: readonly Point[]) {
    for (let k = 1; k < points.length; k++) this.ends.push(this.ends[k - 1]! + Math.hypot(points[k]![0] - points[k - 1]![0], points[k]![1] - points[k - 1]![1]));
    this.length = this.ends[points.length - 1]!;
  }

  at(metres: number): Point {
    const { points, ends } = this;
    let { k } = this;
    while (k > 1 && ends[k - 1]! > metres) k--;
    while (k < points.length - 1 && ends[k]! < metres) k++;
    this.k = k;
    const [a, b] = [points[k - 1]!, points[k]!];
    const t = (metres - ends[k - 1]!) / (ends[k]! - ends[k - 1]!);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** Away from the highway, one metre long, over some metres so that a corner of the line is no corner of the way. */
  direction(metres: number): Point {
    const reach = Math.min(3, Math.max(0.5, metres));
    return unit(this.at(metres - reach), this.at(metres + reach));
  }

  /** The line on which one drives, to the right of the middle: `aside` metres to the right as seen on the way out from the highway. */
  beside(metres: number, aside: number): Point {
    const [x, z] = this.at(metres);
    const [dx, dz] = this.direction(metres);
    return [x - dz * aside, z + dx * aside];
  }
}

/** The points of the way from a lane into a side road or back, in the order in which one drives. */
function through(lane: Lane, line: Middle, leaves: boolean): Point[] {
  const { road, way } = lane;
  const aside = leaves ? ASIDE : -ASIDE;
  const onLane = (x: number): Point => {
    const p = road.at(lane.s(x));
    const d = MIDDLE * way;
    return [p.x - p.tz * d, p.z + p.tx * d];
  };
  // where the two lines cross
  const from = line.direction(LEAVES / 2);
  const start = line.beside(0, aside);
  const side = (metres: number): Point => (metres < 0 ? [start[0] + from[0] * metres, start[1] + from[1] * metres] : line.beside(metres, aside));
  let [crossing, x, off] = [0, 0, Infinity];
  for (let u = CROSS[0]; u <= CROSS[1]; u += 0.25) {
    const { s, d } = road.nearest(...side(u));
    if (Math.abs(d * way - MIDDLE) < off) [crossing, x, off] = [u, lane.s(s), Math.abs(d * way - MIDDLE)];
  }
  // the way round the corner begins and ends as many metres from there as its radius takes
  const sign = leaves ? 1 : -1;
  const lead = unit(onLane(x - 1), onLane(x + 1));
  const out = line.direction(crossing + LEAVES);
  const half = Math.acos(clamp(sign * (lead[0] * out[0] + lead[1] * out[1]), -1, 1)) / 2;
  const legs = clamp((RADIUS * Math.sin(half)) / Math.cos(half) ** 2, ...CORNER);
  const joint = x - sign * legs;
  const [p, q] = [onLane(joint), side(crossing + legs)];
  const [pd, qd] = [unit(onLane(joint - 0.5), onLane(joint + 0.5)), line.direction(crossing + legs)];
  const corner: Point[] = [];
  for (let k = 0; k <= 64; k++) {
    const t = k / 64;
    const [h0, h1, h2, h3] = [(1 + 2 * t) * (1 - t) ** 2, t * (1 - t) ** 2 * 2 * legs, t * t * (3 - 2 * t), t * t * (t - 1) * 2 * legs];
    corner.push([h0 * p[0] + h1 * sign * pd[0] + h2 * q[0] + h3 * qd[0], h0 * p[1] + h1 * sign * pd[1] + h2 * q[1] + h3 * qd[1]]);
  }
  for (let u = crossing + legs + 1; u < line.length; u += 1) corner.push(side(u));
  const points = evenly(corner);
  return leaves ? points : points.reverse();
}

/** The map draws a side road with a few straight pieces. On a real one there are no corners. */
function rounded(points: readonly Point[]): Point[] {
  const line = new Middle(points);
  return Array.from({ length: Math.floor(line.length) + 1 }, (_, m) => {
    const reach = Math.min(ROUNDS, m, line.length - m);
    const sum: Point = [0, 0];
    for (let k = -8; k <= 8; k++) {
      const [x, z] = line.at(m + (k / 8) * reach);
      sum[0] += x / 17;
      sum[1] += z / 17;
    }
    return sum;
  });
}

const unit = (a: Point, b: Point): Point => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const far = Math.hypot(dx, dz);
  return [dx / far, dz / far];
};

/** The same line with points that lie `STEP` metres apart. */
function evenly(points: readonly Point[]): Point[] {
  const line = new Middle(points);
  return Array.from({ length: Math.floor(line.length / STEP) + 1 }, (_, k) => line.at(k * STEP));
}

