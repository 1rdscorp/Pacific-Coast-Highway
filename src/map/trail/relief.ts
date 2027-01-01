/**
 * The shape of a trail on top of its smooth path: ruts, washouts, ledges, rocks that stick out of the ground. A pure function of the place, so that what is drawn, what is solid and what a tyre
 * asks for are one and the same: TrailGrid.ts takes it at the corners of a fine net, and everybody uses that net.
 *
 * A trail is smooth ground with a little roughness, and a list of obstacles along it, written by hand in trails.json. `s` is metres from its start, `d` metres to the right of its middle.
 */
import { clamp, lerp, smoothstep } from '../../core/math';
import { dice } from '../../core/dice';
import { cloudyNoise, NOISE_SIZE } from '../../core/noise';

export type ObstacleKind = 'ruts' | 'gully' | 'ledge' | 'rocks' | 'holes' | 'slab' | 'stones' | 'lean' | 'bar' | 'ford';

export interface Obstacle {
  kind: ObstacleKind;
  /** Where it begins and ends, metres along the trail. A ledge, a gully and a bar stand at the middle of that. */
  from: number; to: number;
  /** Metres: the depth of ruts, holes and gullies, the height of a ledge or a bar, and by how much the largest rock stands out. Of a lean the rise per metre to the right. */
  high: number;
  /** Another number gives another shape of the same kind. */
  seed?: number;
  /** Gullies and ledges: metres that they run along the trail for every metre across it. */
  skew?: number;
  /** Half the width of the largest rock, metres; of ruts, gullies and bars half their own width. */
  size?: number;
  /** Rocks as part of the ground, without models. */
  lumps?: boolean;
}

/** What the ground is like at a place. All but `high` are shares, 0 to 1. */
export interface Relief {
  /** Metres above the smooth path. */
  high: number;
  /** Bare rock; loose stones; grass that is left between the wheel tracks. The rest is trodden earth. */
  rock: number; loose: number; grown: number;
}

/** Deeper and higher than this nothing gets, metres. tools/map sinks the land under a trail by more than `deepest`. */
export const LIMITS = { deepest: 0.6, highest: 1.1 } as const;
/** Half the distance between the two wheels of an axle: the ruts of everybody who has been here. */
const TRACK = 0.78;
/** Obstacles are looked up by stretches of so many metres. */
const STRETCH = 4;
/** A ledge rises within so many metres, which is one and a half cells of the net. */
const FACE = 0.22;

/** Smooth noise from 0 to 1. Channel 0 and 1 have blotches as large as a quarter of `size`, 2 a sixteenth, 3 a sixty-fourth. */
function noise(channel: 0 | 1 | 2 | 3, x: number, y: number, size: number): number {
  const data = cloudyNoise();
  const u = (x / size) * NOISE_SIZE, v = (y / size) * NOISE_SIZE;
  const i = Math.floor(u), j = Math.floor(v);
  const fu = u - i, fv = v - j;
  const mask = NOISE_SIZE - 1;
  const top = (j & mask) * NOISE_SIZE, low = ((j + 1) & mask) * NOISE_SIZE;
  const left = i & mask, right = (i + 1) & mask;
  const a = data[(top + left) * 4 + channel]!, b = data[(top + right) * 4 + channel]!;
  const c = data[(low + left) * 4 + channel]!, e = data[(low + right) * 4 + channel]!;
  return (a + (b - a) * fu + (c + (e - c) * fu - a - (b - a) * fu) * fv) / 255;
}

const pow2 = (v: number): number => v * v;

/** Adds what one obstacle does to a place. `inside` is its share there: 1 in its middle, and 0 at both of its ends. */
type Shape = (o: Obstacle, s: number, d: number, inside: number, out: Relief) => void;

const SHAPES: Record<ObstacleKind, Shape> = {
  ruts(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const wide = o.size ?? 0.2;
    const wander = 0.5 * (noise(0, s, seed * 7.3, 90) - 0.5);
    const side = d - wander < 0 ? 0 : 1;
    const x = Math.abs(Math.abs(d - wander) - TRACK);
    const deep = o.high * inside * (0.45 + 0.75 * noise(1, s, side * 3.7 + seed * 1.9, 24));
    // steep sides, a flat bottom with the lugs of many tyres in it, and what was pressed out of it beside it
    out.high += deep * (0.24 * Math.exp(-pow2((x - 1.55 * wide) / (0.5 * wide))) - 1 + smoothstep(0.6 * wide, 1.35 * wide, x));
    out.grown *= smoothstep(wide, 2 * wide, x);
  },
  gully(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const middle = (o.from + o.to) / 2 + (o.skew ?? 0) * d + 0.5 * (noise(2, d, seed * 5.1, 20) - 0.5);
    const wide = o.size ?? 0.35;
    const x = (s - middle) / Math.hypot(1, o.skew ?? 0);
    out.high -= inside * o.high * (0.7 + 0.5 * noise(1, d, seed * 2.3, 14)) * Math.exp(-pow2(x / wide));
    out.loose = Math.max(out.loose, inside * 0.9 * Math.exp(-pow2(x / (0.8 * wide))));
    out.grown *= 1 - Math.exp(-pow2(x / (2 * wide)));
  },
  ledge(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const at = (o.from + o.to) / 2 + (o.skew ?? 0) * d + 0.8 * (noise(2, d, seed * 5.1, 11) - 0.5) + 0.25 * (noise(3, d, seed * 3.3, 14) - 0.5);
    const high = o.high * (0.7 + 0.6 * noise(1, d, seed * 2.3 + 9, 16));
    // it takes the whole of its length to come up to it and to go down again behind it, so the path stays where it is on average
    const long = o.to - o.from;
    const gentle = clamp((s - o.from) / long, 0, 1);
    out.high += high * (smoothstep(at - FACE / 2, at + FACE / 2, s) - gentle);
    const rock = smoothstep(at - 0.5, at - 0.1, s) * (1 - smoothstep(at + 0.35 * long, at + 0.5 * long, s + 0.8 * noise(2, s, d, 12)));
    out.rock = Math.max(out.rock, rock);
    out.grown *= inside > 0 ? 1 - rock : 1;
  },
  bar(o, s, d, inside, out) {
    const middle = (o.from + o.to) / 2 + (o.skew ?? 0) * d;
    out.high += inside * o.high * (0.85 + 0.3 * noise(2, d, 4, 20)) * Math.exp(-pow2((s - middle) / (o.size ?? 0.5)));
  },
  rocks(o, s, d, inside, out) {
    const most = o.size ?? 0.45;
    const cell = 1.35 * most;
    const seed = (o.seed ?? 0) * 131 + 17;
    const i0 = Math.floor(s / cell), j0 = Math.floor(d / cell);
    out.high += inside * 0.28 * o.high * (noise(2, s, d, 13) - 0.35);
    out.loose = Math.max(out.loose, 0.3 * inside);
    out.grown *= 1 - inside;
    if (!o.lumps) return; // the rocks themselves are models: world/trails/trailRocks.ts
    let high = 0, rock = 0;
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const chance = dice(i, j + 512, seed);
        const wide = most * (0.45 + 0.55 * chance * chance);
        const x = s - (i + 0.15 + 0.7 * dice(i, j + 512, seed + 1)) * cell;
        const y = d - (j + 0.15 + 0.7 * dice(i, j + 512, seed + 2)) * cell;
        if (x * x + y * y > 2.2 * wide * wide) continue;
        // a block: longer than wide, turned any way, with a top that leans, and corners that the wheels have rounded
        const turn = dice(i, j + 512, seed + 3) * 6.2832;
        const [c, n] = [Math.cos(turn), Math.sin(turn)];
        const u = (x * c + y * n) / wide, v = (y * c - x * n) / (0.72 * wide);
        const r = Math.sqrt(Math.sqrt(pow2(u * u) + pow2(v * v)));
        if (r >= 1) continue;
        const top = o.high * (0.35 + 0.65 * chance) * (1 + 0.5 * (dice(i, j + 512, seed + 4) - 0.5) * u + 0.5 * (dice(i, j + 512, seed + 5) - 0.5) * v);
        high = Math.max(high, top * (1 - smoothstep(0.5, 1, r)));
        rock = Math.max(rock, 1 - smoothstep(0.82, 1, r));
      }
    }
    out.high += inside * high;
    out.rock = Math.max(out.rock, inside * rock);
    out.loose = Math.max(out.loose, inside * 0.7 * (1 - rock));
    out.grown *= 1 - inside;
  },
  holes(o, s, d, inside, out) {
    // one wheel of an axle goes down where the other one goes up
    const long = Math.max(2, (o.to - o.from) / Math.max(1, Math.round((o.to - o.from) / 2.6)));
    const wave = Math.sin((Math.PI * (s - o.from)) / long);
    const left = wave > 0 ? wave : 0, right = wave < 0 ? -wave : 0;
    const side = smoothstep(-0.35, 0.35, d);
    const down = pow2(left) * (1 - side) + pow2(right) * side;
    out.high += inside * o.high * (0.35 - down * (0.85 + 0.4 * noise(2, s, d, 20)));
    out.grown *= 1 - inside;
  },
  slab(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    // beds of rock that lie askew: low steps with worn edges
    const bed = 3.2 * noise(0, s + 0.35 * d, d * 1.4 + seed * 11, 26);
    const step = Math.floor(bed), part = bed - step;
    out.high += inside * o.high * (step + smoothstep(0.78, 1, part) - 1.4) * 0.62;
    out.rock = Math.max(out.rock, smoothstep(0.25, 0.55, inside + 0.5 * (noise(2, s, d, 15) - 0.5)));
    out.grown *= 1 - inside;
  },
  stones(o, s, d, inside, out) {
    out.high += inside * o.high * pow2(noise(3, s, d + (o.seed ?? 0), 17));
    out.loose = Math.max(out.loose, inside);
    out.grown *= 1 - inside;
  },
  lean(o, _s, d, inside, out) {
    out.high += inside * o.high * clamp(d, -3, 3);
  },
  ford(o, s, d, inside, out) {
    out.high += inside * o.high * (noise(3, s, d + (o.seed ?? 0), 23) + 0.5 * noise(2, s, d, 23) - 0.7);
    out.loose = Math.max(out.loose, inside);
    out.grown *= 1 - inside;
  },
};
/** Metres over which an obstacle comes and goes at its two ends. Single ones are as long as they are. */
const EASES: Record<ObstacleKind, number> = { ruts: 4, gully: 0.01, ledge: 0.01, rocks: 1, holes: 1.2, slab: 1.5, stones: 2, lean: 7, bar: 0.01, ford: 1.5 };

export class TrailRelief {
  private readonly stretches: Obstacle[][];

  /** `rough`: metres between the lowest and the highest spots of the plain trail. `length` is that of the trail; over its first `joins` metres, and over the last ones if it `returns` to a road, it is as smooth as that. */
  constructor(obstacles: readonly Obstacle[], private readonly rough: number, private readonly length: number, private readonly joins = 12, private readonly begins = 0, private readonly returns = false) {
    this.stretches = Array.from({ length: Math.ceil(length / STRETCH) + 1 }, () => []);
    for (const o of obstacles) {
      for (let k = Math.max(0, Math.floor(o.from / STRETCH)); k <= Math.min(this.stretches.length - 1, Math.floor(o.to / STRETCH)); k++) this.stretches[k]!.push(o);
    }
  }

  /** The ground at a place on the trail. `edge` is how far it reaches to that side; beyond that all of this dies away within a metre. */
  at(s: number, d: number, edge: number, out: Relief): Relief {
    out.high = out.rock = out.loose = 0;
    out.grown = 1;
    const ends = smoothstep(this.begins, this.begins + this.joins, s) * (this.returns ? smoothstep(0, this.joins, this.length - s) : 1);
    const across = 1 - smoothstep(edge, edge + 0.9, Math.abs(d));
    const share = ends * across;
    if (share <= 0) return out;
    const list = this.stretches[clamp(Math.floor(s / STRETCH), 0, this.stretches.length - 1)]!;
    for (const o of list) {
      if (s < o.from || s > o.to) continue;
      const ease = EASES[o.kind];
      SHAPES[o.kind](o, s, d, smoothstep(0, ease, s - o.from) * smoothstep(0, ease, o.to - s), out);
    }
    // everybody drives in the same two tracks, and grass grows between them
    const track = Math.exp(-pow2((Math.abs(d - 0.3 * (noise(0, s, 1, 90) - 0.5)) - TRACK) / 0.3));
    const lumps = this.rough * (0.6 * (noise(0, s, d, 11) - 0.5) + 0.35 * (noise(2, s, d, 9) - 0.5) + 0.12 * (noise(3, s, d, 15) - 0.5));
    out.high += lumps * (1 - 0.35 * track) - 0.35 * this.rough * track;
    out.grown *= 0.8 * (1 - track) * smoothstep(0.5, 0.72, noise(1, s, d, 31) + 0.35 * noise(2, s, d, 13) - 0.1);
    out.high = clamp(out.high, -LIMITS.deepest, LIMITS.highest) * share;
    out.rock *= share;
    out.loose = lerp(1, out.loose, ends) * across;
    out.grown *= share;
    return out;
  }
}
