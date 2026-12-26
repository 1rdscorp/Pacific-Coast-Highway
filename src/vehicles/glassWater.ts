/**
 * What rain does on a windshield, as numbers: how many drops hit it, which of them run, and where to. Nothing is drawn here; src/render/WindshieldWater.ts
 * paints what this works out. Everything is measured on the flat sheet of a pane (panes.ts): u to the left, v up, metres.
 *
 * How many drops there are in the air, how large they are and how fast they fall goes by the classic formulas of Marshall and Palmer (1948) and of Atlas
 * (1973). A drop on glass that leans back by 60 degrees slides down in wind of up to 6 m/s, stands nearly still at 7 m/s and climbs from 8 m/s on
 * (doi.org/10.3390/app14093763).
 */
import { clamp, lerp } from '../core/math';
import type { Pane } from './panes';

/** Smaller drops than this only make a haze, millimetres; and the largest that there are. */
const SMALLEST = 1;
const LARGEST = 5.5;
/** Drops of so many millimetres in the air are so many times as wide when they lie on glass. */
const FLAT = 1.75;
/** The wind along the glass, compared with the speed of the vehicle: at its foot, where it dams up, and near the roof. */
const ALONG = { foot: 0.55, roof: 1.05 };
/** In wind of so many m/s the pull of the air on a drop is half its weight. */
const HOLDS = 7.25;
/**
 * So much of its weight must pull at a drop of 3 mm radius before it leaves its place; and how fast it goes for all that is more than that, m/s, up to the
 * limit.
 */
const STICKS = { share: 0.27, radius: 0.003 };
const RUNS = { gain: 0.3, most: 1.7 };
/** The air flows off to the pillars: at the sides of the glass so much of its pull points there. */
const ASIDE = 0.4;

/** Drops of rain so hard, mm per hour: how many of more than SMALLEST there are in a cubic metre, and how many millimetres larger than that they are on average. */
function dropsInAir(rain: number): { many: number; larger: number } {
  if (rain <= 0) return { many: 0, larger: 0 };
  const slope = 4.1 * rain ** -0.21;
  return { many: (8000 / slope) * Math.exp(-slope * SMALLEST), larger: 1 / slope };
}

/** How fast a drop of so many millimetres falls, m/s. */
const fallSpeed = (size: number): number => Math.max(0, 9.65 - 10.3 * Math.exp(-0.6 * size));

/** Which way a pane faces: the way out of it, one metre long, y up and z ahead. */
interface Facing { readonly out: { readonly y: number; readonly z: number } }
/** How many cubic metres of the air with its drops, which fall at `fall` m/s, meet a square metre of a pane in a second. `speed` is that of the vehicle, m/s. */
const swept = ({ out }: Facing, fall: number, speed: number): number => Math.max(0, fall * out.y + speed * out.z);

/** How many drops hit a square metre of a pane in a second. */
export function hits(pane: Facing, rain: number, speed: number): number {
  const { many, larger } = dropsInAir(rain);
  return many * swept(pane, fallSpeed(SMALLEST + larger), speed);
}

/** And how much water that is, mm per hour on the glass, where `rain` is what falls on level ground. At speed a windshield meets several times as much of it. */
export function pours(pane: Facing, rain: number, speed: number): number {
  const fall = fallSpeed(SMALLEST + dropsInAir(rain).larger);
  return (rain * swept(pane, fall, speed)) / fall;
}

/** What pulls at the drops, besides their weight: speed of the vehicle, m/s, and how it speeds up, ahead and to the left, in g. */
export interface Pull { speed: number; ahead: number; left: number }

/**
 * How a drop of this radius moves on a pane, metres per second to the left and up; `share` is how far up it is on the glass, and `aside` how far to the left,
 * -1 to 1.
 */
export function flow({ out, v }: Pick<Pane, 'out' | 'v'>, radius: number, share: number, aside: number, { speed, ahead, left }: Pull): [u: number, v: number] {
  const wind = Math.abs(speed) * lerp(ALONG.foot, ALONG.roof, share) * Math.sign(speed);
  const drag = 0.5 * (wind / HOLDS) * Math.abs(wind / HOLDS) * Math.sign(out.z || 1);
  const up = drag - v.y - ahead * v.z;
  const side = ASIDE * aside * Math.abs(drag) - left;
  const pull = Math.hypot(up, side);
  const free = pull - (STICKS.share * STICKS.radius) / Math.max(radius, 1e-4);
  if (free <= 0) return [0, 0];
  const fast = Math.min(RUNS.most, RUNS.gain * free);
  return [(fast * side) / pull, (fast * up) / pull];
}

/** The radius on glass of a drop that has fallen, metres; `dice` is a random number from 0 to 1. */
export function spread(rain: number, dice: number): number {
  const { larger } = dropsInAir(rain);
  return (Math.min(LARGEST, SMALLEST - larger * Math.log(1 - 0.999 * dice)) * FLAT) / 2000;
}

/**
 * A drop that runs: its place and radius, metres to the next bead that it leaves, for how many seconds it has been there, and by how much it has turned off its
 * way.
 */
interface Runner { u: number; v: number; radius: number; bead: number; age: number; veer: number }

/** Numbers of a drop for the painter: place, radius, how many times longer than wide; the way along it, how strongly it covers, and a random number. */
export const DROP = 8;
/**
 * And of a piece of glass that is wiped clean: its four corners in pairs, how much film stays, how strongly it is wiped, whether it is a blade, and a random
 * number.
 */
export const WIPED = 12;

/**
 * Of the drops that hit, this share is heavy enough to run, and more of them while the wind drives them: as much as it does where a drop of `radius` goes
 * `fast`, m/s. Then smaller ones run as well. `wind` counts as driven by more than this share of that.
 */
const HEAVY = { still: 0.004, driven: 0.05, radius: 0.0032, fast: 0.5, wind: 0.3 };
/**
 * The radius of a runner when it sets out, metres, on glass that the wind does not reach and in the wind; the largest it gets, and it is gone when it has
 * become smaller than the last.
 */
const RUNNER = { still: [0.0025, 0.0048], driven: [0.0018, 0.0034], most: 0.0062, least: 0.0011 } as const;
/**
 * One that waits grows with the rain by so many metres of radius in a second, for so many seconds, and one that runs by so much for every metre of its way.
 * Rain of `full` mm per hour counts fully.
 */
const GROWS = { waits: 0.00035, seconds: 12, runs: 0.0016, full: 6 };
/**
 * It leaves a bead behind after so many of its own radii, of so much of its own radius, and loses so much of it with each; and catches so much of the rain on
 * its way.
 */
const BEADS = { every: [2.5, 9], size: [0.2, 0.42], costs: 0.035 } as const;
/** The way of a slow drop is crooked: it turns by so many radians, after so many metres. */
const CROOKED = { angle: 0.9, metres: 0.012 };
/** The wind smears a drop that hits: from the first speed on, and up to `long` times as long as wide at the second, m/s. */
const SMEARS = { from: 9, to: 23, long: 1.6 };
/** A drop that runs is drawn out by so much for every m/s, up to the limit; and it wipes a trail a little wider than itself, leaving a film. */
const TAIL = { perSpeed: 2.4, most: 1.8 };
const TRAIL = { wide: 1.12, film: 0.22, share: 0.92 };
/** Drops of water that a blade pushes along: so many of them for each metre of it, their radius, and how far ahead of the rubber they are, metres. */
const RIDGE = { many: 34, radius: [0.0016, 0.0036], ahead: 0.004 } as const;
/** The way of a blade is drawn in pieces with straight edges that are no longer than this, radians. More than so many of them do not come up in one frame. */
const SWEEP = 0.08;
const MOST_PARTS = 24;

export interface Limits { drops: number; runners: number }

export class GlassWater {
  /** What to paint in this frame: `count` drops and `wipes` pieces that are wiped. */
  readonly drops: Float32Array;
  readonly wiped: Float32Array;
  count = 0;
  wipes = 0;
  private readonly runners: Runner[] = [];
  private owed = 0;
  private owedRunners = 0;

  constructor(private readonly pane: Pane, private readonly limits: Limits, private readonly dice: () => number) {
    this.drops = new Float32Array((limits.drops + limits.runners * 3 + 200) * DROP);
    this.wiped = new Float32Array((limits.runners + 3 * MOST_PARTS) * WIPED);
  }

  /** Forgets every drop that runs. */
  clear(): void {
    this.runners.length = this.count = this.wipes = 0;
  }

  begin(): void {
    this.count = this.wipes = 0;
  }

  /** The drops that hit within `dt` seconds, anywhere on the glass. More than there is room for become fewer and larger ones. */
  rain(dt: number, rain: number, speed: number): void {
    const { pane: { low, high }, dice, limits } = this;
    const area = (high.x - low.x) * (high.y - low.y);
    this.owed += hits(this.pane, rain, speed) * area * dt;
    const wanted = Math.floor(this.owed);
    this.owed -= wanted;
    const many = Math.min(wanted, limits.drops);
    const larger = Math.min(1.8, Math.sqrt(wanted / Math.max(many, 1)));
    const windy = clamp((speed - SMEARS.from) / (SMEARS.to - SMEARS.from), 0, 1);
    for (let k = 0; k < many; k++) {
      const [u, v] = [lerp(low.x, high.x, dice()), lerp(low.y, high.y, dice())];
      // in the wind a drop bursts and smears upwards
      this.drop(u, v, spread(rain, dice()) * larger, 1 + windy * SMEARS.long * dice(), 0, 1, 0.75 + 0.25 * dice());
    }
  }

  /** Lets the runners run for `dt` seconds. */
  run(dt: number, rain: number, pull: Pull): void {
    const { pane, runners, limits, dice } = this;
    const { low, high } = pane;
    const [wide, tall] = [high.x - low.x, high.y - low.y];
    const [, up] = flow(pane, HEAVY.radius, 0.6, 0, pull);
    const driven = clamp(Math.abs(up) / HEAVY.fast, 0, 1);
    const grows = Math.min(1, rain / GROWS.full);
    this.owedRunners += hits(pane, rain, pull.speed) * wide * tall * dt * lerp(HEAVY.still, HEAVY.driven, driven);
    for (; this.owedRunners >= 1; this.owedRunners--) {
      if (runners.length >= limits.runners) continue;
      const [small, large] = driven > HEAVY.wind ? RUNNER.driven : RUNNER.still;
      runners.push({ u: lerp(low.x, high.x, dice()), v: lerp(low.y, high.y, dice()), radius: lerp(small, large, dice()), bead: 0, age: 0, veer: 0 });
    }
    for (let k = runners.length - 1; k >= 0; k--) {
      const r = runners[k]!;
      r.age += dt;
      const [u0, v0] = [r.u, r.v];
      let [du, dv] = flow(pane, r.radius, (v0 - low.y) / tall, (2 * (u0 - low.x)) / wide - 1, pull);
      const fast = Math.hypot(du, dv);
      if (fast < 1e-4) { // it waits, and grows with the rain
        r.radius += GROWS.waits * dt * grows;
        if (r.age > GROWS.seconds) runners.splice(k, 1);
        continue;
      }
      // slow drops look for their way, fast ones are blown straight on
      const far = fast * dt;
      if (dice() < far / CROOKED.metres) r.veer = CROOKED.angle * (dice() * 2 - 1) * clamp(0.25 / fast, 0.12, 1);
      const [c, s] = [Math.cos(r.veer), Math.sin(r.veer)];
      [du, dv] = [du * c - dv * s, du * s + dv * c];
      r.u += du * dt;
      r.v += dv * dt;
      if (r.u < low.x || r.u > high.x || r.v < low.y || r.v > high.y || r.radius < RUNNER.least) {
        runners.splice(k, 1);
        continue;
      }
      const [x, y] = [du / fast, dv / fast];
      const long = 1 + Math.min(TAIL.most, fast * TAIL.perSpeed);
      const back = r.radius * (long + 0.3);
      this.wipe(u0 - x * back, v0 - y * back, r.u, r.v, r.radius * TRAIL.wide, TRAIL.film, TRAIL.share);
      r.bead -= far;
      if (r.bead <= 0) {
        const bead = r.radius * lerp(...BEADS.size, dice());
        this.drop(u0 - x * back + y * r.radius * (dice() - 0.5), v0 - y * back - x * r.radius * (dice() - 0.5), bead, 1 + dice(), x, y, 0.9);
        r.bead = r.radius * lerp(...BEADS.every, dice()) * (1 + fast * 3);
        r.radius *= 1 - BEADS.costs;
      }
      r.radius = Math.min(RUNNER.most, r.radius + GROWS.runs * far * grows);
      this.drop(r.u - x * r.radius * (long - 1), r.v - y * r.radius * (long - 1), r.radius, long, x, y, 1);
    }
  }

  /**
   * A blade has moved from one place to another and has taken along what was in its way. `from` and `to` are its two ends then and now: [near u, near v, far u,
   * far v].
   */
  sweep(from: readonly [number, number, number, number], to: readonly [number, number, number, number], wet: number): void {
    const { dice, runners } = this;
    const [ax, ay, bx, by] = from;
    const [cx, cy, dx, dy] = to;
    const moved = Math.hypot(dx - bx, dy - by);
    if (moved < 1e-5) return;
    const long = Math.hypot(dx - cx, dy - cy);
    const [ux, uy, vx, vy] = [(bx - ax) / long, (by - ay) / long, (dx - cx) / long, (dy - cy) / long];
    const turned = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const parts = Math.min(MOST_PARTS, Math.ceil(Math.abs(turned) / SWEEP) || 1);
    // it has turned about a place that lies beside the middle of the way of each of its ends
    const bend = Math.abs(turned) > 1e-3 ? 0.5 / Math.tan(turned / 2) : 0;
    const [px, py] = [(bx + dx) / 2 - (dy - by) * bend, (by + dy) / 2 + (dx - bx) * bend];
    const at = (t: number): [number, number, number, number] => {
      if (!bend) return [lerp(ax, cx, t), lerp(ay, cy, t), lerp(bx, dx, t), lerp(by, dy, t)];
      const [c, s] = [Math.cos(turned * t), Math.sin(turned * t)];
      const round = (x: number, y: number): [number, number] => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c];
      return [...round(ax, ay), ...round(bx, by)];
    };
    for (let k = 0; k < parts; k++) this.piece(...at(k / parts), ...at((k + 1) / parts), 1, 1, 1);
    for (let k = runners.length - 1; k >= 0; k--) {
      const { u, v } = runners[k]!;
      if (inside(u, v, ax, ay, bx, by, dx, dy) || inside(u, v, ax, ay, dx, dy, cx, cy)) runners.splice(k, 1);
    }
    // the water that it pushes along stands in front of the rubber
    const ahead = Math.sign((dx - bx) * -vy + (dy - by) * vx);
    const many = RIDGE.many * long * clamp(wet, 0, 1);
    for (let k = 0; k < many; k++) {
      const t = (k + dice()) / many;
      const radius = lerp(...RIDGE.radius, dice()) * (0.6 + 0.4 * wet);
      const off = ahead * (RIDGE.ahead + 0.4 * radius * dice());
      this.drop(lerp(cx, dx, t) - vy * off, lerp(cy, dy, t) + vx * off, radius, 1.5 + 2 * dice(), vx, vy, 0.8);
    }
  }

  private drop(u: number, v: number, radius: number, long: number, x: number, y: number, covers: number): void {
    const { drops, dice } = this;
    const o = this.count * DROP;
    if (o + DROP > drops.length) return;
    this.count++;
    drops[o] = u;
    drops[o + 1] = v;
    drops[o + 2] = radius;
    drops[o + 3] = long;
    drops[o + 4] = x;
    drops[o + 5] = y;
    drops[o + 6] = covers;
    drops[o + 7] = dice();
  }

  /** A trail from one place to another, this wide to each side. */
  private wipe(u0: number, v0: number, u1: number, v1: number, half: number, film: number, share: number): void {
    const far = Math.hypot(u1 - u0, v1 - v0) || 1;
    const [x, y] = [(-(v1 - v0) / far) * half, ((u1 - u0) / far) * half];
    this.piece(u0 - x, v0 - y, u0 + x, v0 + y, u1 - x, v1 - y, u1 + x, v1 + y, film, share, 0);
  }

  private piece(...all: [number, number, number, number, number, number, number, number, number, number, number]): void {
    const o = this.wipes * WIPED;
    if (o + WIPED > this.wiped.length) return;
    this.wipes++;
    this.wiped.set(all, o);
    this.wiped[o + 11] = this.dice();
  }
}

/** Whether a place is in a triangle. */
function inside(x: number, y: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const side = (px: number, py: number, qx: number, qy: number) => (qx - px) * (y - py) - (qy - py) * (x - px);
  const [p, q, r] = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
  return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0);
}
