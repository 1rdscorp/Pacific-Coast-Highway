/**
 * What makes a trail difficult, one kind after the other: ruts, washouts, ledges, side slopes. Each is a pure function of the place that adds to the height of the ground, and says where that is bare rock
 * or loose stone. relief.ts puts them together. `s` is metres from the start of the trail, `d` metres to the right of its middle.
 *
 * The rocks themselves are models (world/trails/trailRocks.ts): on a net of 20 cm they would be smeared lumps. Here they only leave the low mounds in which they lie.
 */
import { dice } from '../../core/dice';
import { clamp, lerp, smoothstep } from '../../core/math';
import { cloudyNoise, NOISE_SIZE } from '../../core/noise';

/** Something that goes on for a while, or stands across the trail. */
export interface Stretch {
  kind: 'ruts' | 'gully' | 'ledge' | 'rocks' | 'holes' | 'slab' | 'stones' | 'lean' | 'bar' | 'ford' | 'wash' | 'grass' | 'leaves';
  /** Where it begins and ends, metres along the trail. A ledge, a gully and a bar stand at the middle of that. */
  from: number; to: number;
  /**
   * Metres: the depth of ruts, holes, gullies and washes, the height of a ledge or a bar, and by how much the largest rock stands out. Of a lean the rise per metre to the
   * right, of grass the share of the ground beside the wheel tracks that it covers, and of fallen leaves the share of all of it, 0 to 1.
   */
  high: number;
  /** Another number gives another shape of the same kind. */
  seed?: number;
  /** Gullies, ledges and bars: metres that they run along the trail for every metre across it. */
  skew?: number;
  /** Half the width of the largest rock, metres; of ruts, gullies, washes and bars half their own width; of a ledge how far its face leans back. */
  size?: number;
}

/** One rock that stands exactly here: the two that make a gate, or the one in the middle that has a way round on either side. */
export interface Boulder {
  kind: 'boulder';
  /** Metres along the trail and to the right of its middle; half its width, or more if it would be too flat to stand out of the ground as far as `high` says. */
  at: number; d: number; size: number; high: number;
  /** Which of the models rock-1 to rock-6, and how far it is turned, degrees. */
  shape?: number; turn?: number;
}
export type Obstacle = Stretch | Boulder;

/** What the ground is like at a place. All but `high` are shares, 0 to 1. */
export interface Relief {
  /** Metres above the smooth path. */
  high: number;
  /** Bare rock; loose stones; ground that wheels have polished; fallen leaves; grass that is left between the tracks; damp earth, which is dark. The rest is trodden earth. */
  rock: number; loose: number; worn: number; leaves: number; grown: number; damp: number;
  /** How much of the ground beside the tracks the grass covers: what grows comes of this. */
  grass: number;
}

/** Half the distance between the two wheels of an axle: the ruts of everybody who has been here. */
export const TRACK = 0.78;
/** A ledge rises within so many metres if nobody says otherwise, which is one and a half cells of the net. */
const FACE = 0.3;
/**
 * A ledge is so much higher on one side than in the middle, and so much lower on the other, as a share. There its foot has broken off as well: up to this share of its height lies in front as a step of its own, so
 * many metres ahead. It is broken into blocks as wide as the last number, each a little further out or back, and a little higher or lower, than the next.
 */
const LEDGE = { lopsided: 0.28, broken: 0.5, ahead: 0.75, block: 0.62 };

/** A hole is as deep as it gets from so far beside the middle of the trail on, metres, and towards the other side it has come to an end within about twice the second number: who keeps to one side does not get past it. */
const HOLE = { from: 0.45, fades: 0.5 };

const pow2 = (v: number): number => v * v;

/** Smooth noise from 0 to 1. Channel 0 and 1 have blotches as large as a quarter of `size`, 2 a sixteenth, 3 a sixty-fourth. */
export function noise(channel: 0 | 1 | 2 | 3, x: number, y: number, size: number): number {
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

/** Metres to the right of the middle at which the middle between the two wheel tracks lies: nobody drives quite straight, but all of them drive alike. */
export const wander = (s: number): number => 0.8 * (noise(0, s, 7.3, 90) - 0.5) + 0.7 * (noise(1, s, 29, 143) - 0.5) + 0.3 * (noise(1, s, 3.1, 24) - 0.5);

/** Adds what one obstacle does to a place. `inside` is its share there: 1 in its middle, and 0 at both of its ends. */
export type Shape = (o: Stretch, s: number, d: number, inside: number, out: Relief) => void;

export const SHAPES: Record<Stretch['kind'], Shape> = {
  ruts(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const from = d - wander(s);
    const side = from < 0 ? 0 : 1;
    // each of the two winds a little by itself, and is wide here and narrow there
    const wide = (o.size ?? 0.2) * (0.75 + 0.6 * noise(1, s, side * 5.3 + seed, 31));
    const x = Math.abs(Math.abs(from) - TRACK + 0.22 * (noise(1, s, side * 9.1 + seed * 1.7, 37) - 0.5));
    const deep = o.high * inside * (0.3 + 1.05 * noise(1, s, side * 3.7 + seed * 1.9, 24));
    // steep sides, a flat bottom, and what was pressed out of it beside it
    out.high += deep * (0.24 * Math.exp(-pow2((x - 1.55 * wide) / (0.5 * wide))) - 1 + smoothstep(0.6 * wide, 1.35 * wide, x));
    out.worn = Math.max(out.worn, inside * (1 - smoothstep(0.6 * wide, 1.2 * wide, x)));
    out.grown *= 1 - inside * (1 - smoothstep(wide, 2 * wide, x));
  },
  wash(o, s, d, inside, out) {
    // the rain has cut a channel that winds down the trail from one side to the other
    const seed = o.seed ?? 0;
    const wide = (o.size ?? 0.26) * (0.7 + 0.7 * noise(1, s, seed * 1.3, 29));
    const x = Math.abs(d - 2.6 * (noise(0, s, seed * 4.7, 64) - 0.5) - 0.5 * (noise(2, s, seed * 3.1, 31) - 0.5));
    const deep = o.high * inside * (0.45 + 0.8 * noise(1, s, seed * 2.9, 22));
    out.high -= deep * (1 - smoothstep(0.35 * wide, 1.3 * wide, x));
    out.loose = Math.max(out.loose, 0.82 * inside * (1 - smoothstep(0.5 * wide, 1.1 * wide, x)));
    out.grown *= 1 - inside * (1 - smoothstep(wide, 2 * wide, x));
  },
  gully(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const middle = (o.from + o.to) / 2 + (o.skew ?? 0) * d + 0.8 * (noise(2, d, seed * 5.1, 17) - 0.5);
    const wide = (o.size ?? 0.35) * (0.8 + 0.5 * noise(1, d, seed * 3.7, 11));
    const x = (s - middle) / Math.hypot(1, o.skew ?? 0);
    const cut = Math.exp(-pow2(x / wide));
    out.high -= inside * o.high * (0.65 + 0.6 * noise(1, d, seed * 2.3, 14)) * cut;
    out.loose = Math.max(out.loose, inside * 0.82 * Math.exp(-pow2(x / (0.8 * wide))));
    out.grown *= 1 - Math.exp(-pow2(x / (2 * wide)));
  },
  ledge(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    const face = (o.size ?? FACE) / 2;
    const block = Math.floor(d / LEDGE.block + dice(seed, 3));
    const at = (o.from + o.to) / 2 + (o.skew ?? 0) * d + 0.7 * (noise(2, d, seed * 5.1, 11) - 0.5) + 0.4 * (dice(block + 64, seed, 1) - 0.5);
    // there is a better side and a worse one
    const side = (dice(seed, 7) < 0.5 ? -1 : 1) * d;
    const high = o.high * (1 + LEDGE.lopsided * clamp(side / 1.4, -1, 1) + 0.26 * (dice(block + 64, seed, 2) - 0.5));
    const broken = LEDGE.broken * smoothstep(0.2, 1, -side);
    const rise = (1 - broken) * smoothstep(at - face, at + face, s) + broken * smoothstep(at - LEDGE.ahead - face, at - LEDGE.ahead + face, s);
    // it takes the whole of its length to come up to it and to go down again behind it, so the path stays where it is on average
    const long = o.to - o.from;
    out.high += high * (rise - clamp((s - o.from) / long, 0, 1)) * (inside > 0 ? 1 : 0);
    const behind = (s - at) / (0.5 * long) + 0.9 * (noise(2, s, d + seed, 10) - 0.5) + 0.4 * (noise(1, d, seed, 9) - 0.5);
    const rock = smoothstep(at - LEDGE.ahead * broken * 2 - 0.45, at - LEDGE.ahead * broken * 2 - 0.1, s) * (1 - smoothstep(0.5, 0.8, behind));
    out.high += 0.05 * rock * (noise(1, s, d + seed, 7) - 0.5);
    out.rock = Math.max(out.rock, rock);
    out.grown *= 1 - rock;
  },
  bar(o, s, d, inside, out) {
    const middle = (o.from + o.to) / 2 + (o.skew ?? 0) * d + 0.5 * (noise(1, d, (o.seed ?? 0) * 3.3, 15) - 0.5);
    out.high += inside * o.high * (0.8 + 0.4 * noise(2, d, 4 + (o.seed ?? 0), 20)) * Math.exp(-pow2((s - middle) / (o.size ?? 0.5)));
  },
  grass(o, _s, _d, inside, out) {
    out.grass = lerp(out.grass, o.high, inside);
  },
  leaves(o, s, d, inside, out) {
    // the wind has swept them together, and wheels have thrown them aside
    const lies = smoothstep(1.05 - o.high, 1.35 - o.high, 0.7 * noise(1, s, d + 40, 15) + 0.5 * noise(2, s, d, 17));
    out.leaves = Math.max(out.leaves, inside * lies * (1 - 0.6 * Math.exp(-pow2((Math.abs(d - wander(s)) - TRACK) / 0.3))));
  },
  rocks(o, s, d, inside, out) {
    out.high += inside * 0.35 * o.high * (noise(1, s, d, 9) + 0.5 * noise(2, s, d, 13) - 0.6);
    out.loose = Math.max(out.loose, inside * (0.3 + 0.5 * smoothstep(0.45, 0.7, noise(0, s, d, 12))));
    out.grown *= 1 - inside;
  },
  holes(o, s, d, inside, out) {
    // one wheel of an axle goes down where the other one goes up
    const long = Math.max(2, (o.to - o.from) / Math.max(1, Math.round((o.to - o.from) / 2.6)));
    const k = Math.floor((s - o.from) / long);
    const along = Math.sin((Math.PI * (s - o.from)) / long - Math.PI * k);
    const side = k % 2 ? 1 : -1;
    const across = Math.exp(-pow2(Math.max(0, HOLE.from + 0.25 * (dice(k, o.seed ?? 0, 5) - 0.5) - side * d) / HOLE.fades)); // open to the outside, as where the edge has given way
    out.high += inside * o.high * (0.3 - pow2(along) * across * (0.75 + 0.5 * dice(k, o.seed ?? 0, 6)) * (0.9 + 0.3 * noise(2, s, d, 20)));
    out.grown *= 1 - inside;
    const hole = pow2(along) * across;
    // the bottom is damp, and round the hole lies bare what spinning wheels have thrown out of it
    out.damp = Math.max(out.damp, inside * smoothstep(0.05, 0.2, o.high * hole));
    out.worn = Math.max(out.worn, inside * smoothstep(0.02, 0.1, hole) * (1 - smoothstep(0.15, 0.35, hole)));
  },
  slab(o, s, d, inside, out) {
    const seed = o.seed ?? 0;
    // beds of rock that lie askew: low steps with worn edges
    const bed = 3.2 * noise(0, s + 0.35 * d, d * 1.4 + seed * 11, 26);
    const step = Math.floor(bed), part = bed - step;
    out.high += inside * o.high * ((step + smoothstep(0.78, 1, part) - 1.4) * 0.62 + 0.25 * (noise(1, s, d, 8) - 0.5));
    out.rock = Math.max(out.rock, smoothstep(0.3, 0.6, inside));
    out.grown *= 1 - inside;
  },
  stones(o, s, d, inside, out) {
    const patch = inside * smoothstep(0.25, 0.5, noise(1, s, d + (o.seed ?? 0) * 3, 19));
    out.high += patch * o.high * (pow2(noise(2, s, d + (o.seed ?? 0), 8)) + 0.3 * noise(3, s, d, 21));
    out.loose = Math.max(out.loose, patch * 0.82);
    out.grown *= 1 - 0.7 * patch;
  },
  lean(o, _s, d, inside, out) {
    out.high += inside * o.high * clamp(d, -3, 3);
  },
  ford(o, s, d, inside, out) {
    out.high += inside * o.high * (noise(2, s, d + (o.seed ?? 0), 9) + 0.4 * noise(3, s, d, 23) - 0.7);
    out.loose = Math.max(out.loose, 0.82 * inside);
    out.grown *= 1 - inside;
  },
};

/**
 * Metres over which each kind comes and goes at its two ends. What stands across the trail is as long as it is, and is nothing at its ends by itself. Those with a `ragged` end come and go in tongues and
 * patches, and not along a line.
 */
export const EASES: Record<Stretch['kind'], { over: number; ragged?: true }> = {
  ruts: { over: 6 }, wash: { over: 4 }, gully: { over: 0.01 }, ledge: { over: 0.01 }, rocks: { over: 2, ragged: true }, holes: { over: 1.2 }, slab: { over: 2, ragged: true },
  stones: { over: 4, ragged: true }, lean: { over: 7 }, bar: { over: 0.01 }, ford: { over: 2, ragged: true }, grass: { over: 9 }, leaves: { over: 8 },
};

/** The share of an obstacle at a place, by where it begins and ends. */
export function insideOf(o: Stretch, s: number, d: number): number {
  const { over, ragged } = EASES[o.kind];
  const from = Math.min(s - o.from, o.to - s);
  if (from <= 0) return 0;
  const inside = smoothstep(0, over, from);
  return ragged ? smoothstep(0, 0.5, from) * smoothstep(0.35, 0.65, inside + 1.1 * (noise(2, s, d + (o.seed ?? 0) * 2.7, 13) - 0.5)) : inside;
}
