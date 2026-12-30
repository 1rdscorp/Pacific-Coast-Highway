/**
 * The bank of fog that drifts in from the sea: where it lies, how thick it is there and how high it reaches.
 *
 * Cool sea air is a shallow layer with a lid of warm air on it. Over the open sea the lid is low, and in front of mountains the air piles up twice as high. Its
 * top is uneven, and just under it the fog is thickest: whoever drives up a mountain sees less and less, and then comes out into the sun within a few seconds.
 * Parts of it are thinner, above all where it lies shallow on a slope, and all of it moves with the wind.
 *
 * Plain numbers, without three.js. The formulas are here twice: for scripts, which want to know how far the driver sees and how much light gets down to him,
 * and as shader code for the picture of the bank from above that all materials share (FogMap.ts).
 */
import type { Weather } from '../../config/conditions';
import { WEATHERS } from '../../config/conditions';
import { clamp, lerp, smoothstep } from '../../core/math';
import { lookUp } from './fogNoise';
import type { Hills } from './Hills';
import { SMOOTH_LOOK_GLSL, smoothLook } from './smoothLook';

/** Over the open sea the top is so high, as a share of its height in front of mountains. */
const OPEN = 0.5;
/** From the first of these shares of high land around a place on the air begins to pile up, and at the second it has reached its full height. */
const PILED = [0.03, 0.2] as const;
/** Land counts as high between these heights, metres, and around a place means: with weights that fall to 61% at this distance, metres. */
const HIGH = [100, 300] as const;
const AROUND = 1200;
/** Width of the cells in which that is known, as a number of steps of the map of hills. */
const COARSE = 4;

/**
 * After so many metres the patterns repeat: thicker and thinner parts of 200 to 800 m, long swells of the top, lumps on it, and fine ones. All of them fit into
 * LONGEST.
 */
const SIZES = { patches: 3072, swells: 5120, lumps: 1280, fine: 256 };
const LONGEST = 15_360;
/** How far these reach above and below the average top, metres, at a noise of 1 and 0. */
const RELIEF = { swells: 26, lumps: 30, fine: 9 };
/** Thicker and thinner parts: so far from the average at a noise of 1 and 0, in the most torn fog. */
const TORN = 1.7;
/** Where the bank is thinner than the second number, metres, it dissolves, down to this share of its thickness. */
const SHALLOW = { from: -5, to: 45, left: 0.5 };
/** The fog moves so many times faster than the wind on the ground. */
const FASTER = 2;
/** While it comes, its top climbs from this height on, metres; and it begins as single patches that grow together. */
const RISES = -12;

/** Over so many metres up and down the top is soft. */
export const SOFT = 13;
/**
 * Just under the top it is so many times thicker than usual, and further down it falls to the second number: 37% of the way are left after so many times SOFT.
 */
export const PROFILE = { most: 2, least: 0.85, falls: 3 };
/** Nothing of the bank is further above or below the average height of its top than this, metres. */
const MOST = 0.5 * (RELIEF.swells + RELIEF.lumps + RELIEF.fine) + SOFT / 2;

/**
 * How a line of sight is cut into pieces, along each of which the top counts as a straight slope. Each piece is so many times `longer` than the one before.
 * Together they reach `deep` times the way in which 63% of the light are lost where the fog is as thick as usual; whoever is above the bank or close under its
 * top may have a long way through its unevenness before that, which counts up to `skims` metres. What lies behind is one more piece, for whose far end the bank
 * `last` metres further on stands at most.
 */
export const PIECES = { longer: 1.6, deep: 5, skims: 4000, last: 1200 };

/** Metres from a place to those around it at which the fog counts for the sight there. */
const AHEAD = 80;
const ROUND = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** A line that is followed until it ends in the fog begins with a step of so many metres, and each one is so many times longer than the one before. */
const LINE = { first: 30, longer: 1.18 };

/** Height of the top at a place, metres above the sea, and how thick the fog is there compared with the usual. */
export interface Bank { top: number; thick: number }
interface Point { x: number; y: number; z: number }

/** How thick the fog is `u` times SOFT below the level where it begins (half of SOFT above its top). */
export function profile(u: number): number {
  const { most, least, falls } = PROFILE;
  return u <= 0 ? 0 : u < 1 ? most * u * u * (3 - 2 * u) : least + (most - least) * Math.exp((1 - u) / falls);
}
/** The same added up from the top down to there, in units of SOFT. */
export function profileSum(u: number): number {
  const { most, least, falls } = PROFILE;
  if (u <= 0) return 0;
  return u < 1 ? most * u * u * u * (1 - 0.5 * u) : 0.5 * most + least * (u - 1) + (most - least) * falls * (1 - Math.exp((1 - u) / falls));
}

export class FogBank {
  /** Light that is lost per metre where the fog is as thick as usual, 0 while there is none. */
  loss = 0;
  /** How much of it has come, 0 to 1. */
  fill = 0;
  /** Height of the top in front of mountains, metres above the sea, and how torn it is, 0 to 1. */
  lid = 0;
  torn = 0;
  /** How far the wind has carried it, metres to the east and to the south. */
  readonly drift: [east: number, south: number] = [0, 0];
  /** Share of high land around, in cells of `cell` metres, the first one at x0, z0. */
  readonly piles: { shares: Float32Array; columns: number; rows: number; cell: number; x0: number; z0: number };

  constructor(readonly hills: Hills) {
    this.piles = around(hills);
  }

  /** Call once per frame. */
  follow({ fog, fogTop, fogPatches, wind: [east, south] }: Weather, dt: number): void {
    this.fill = clamp(fog / WEATHERS.fog.fog, 0, 1);
    this.loss = this.fill > 0 ? Math.max(fog, WEATHERS.fog.fog) : 0;
    this.lid = fogTop;
    this.torn = fogPatches;
    this.move(east * FASTER * dt, south * FASTER * dt);
  }

  /** The clock has jumped, and the wind has carried the bank on meanwhile: every hour has its own. */
  jump([east, south]: Weather['wind'], hours: number): void {
    this.drift.fill(0);
    this.move(east * FASTER * hours * 3600, south * FASTER * hours * 3600);
  }

  private move(east: number, south: number): void {
    this.drift[0] = (this.drift[0] + east) % LONGEST;
    this.drift[1] = (this.drift[1] + south) % LONGEST;
  }

  /** Average height of the top in front of mountains, or as far out at sea as this share says: 0 far out, metres above the sea. */
  average(piled: number): number {
    return lerp(RISES, this.lid * lerp(OPEN, 1, piled), this.fill);
  }

  /** All of the bank is below the first of these heights, and below the second one nothing sticks out of it. */
  get highest(): number { return this.average(1) + MOST; }
  get lowest(): number { return this.average(0) - MOST; }

  /** At a map position. */
  at(x: number, z: number): Bank {
    const { fill, torn, drift } = this;
    const noise = (channel: number, size: number) => lookUp(channel, (x - drift[0]) / size, (z - drift[1]) / size);
    const piled = smoothstep(...PILED, this.piledUp(x, z));
    const patches = noise(0, SIZES.patches);
    const relief = RELIEF.swells * (noise(1, SIZES.swells) - 0.5) + RELIEF.lumps * (noise(2, SIZES.lumps) - 0.5) + RELIEF.fine * (noise(3, SIZES.fine) - 0.5);
    const top = this.average(piled) + relief * lerp(0.4, 1, fill);
    const shallow = lerp(SHALLOW.left, 1, smoothstep(SHALLOW.from, SHALLOW.to, top - this.ground(x, z)));
    const come = smoothstep(1 - 1.35 * fill, 1.35 - 1.35 * fill, 0.75 * patches + 0.25 * (1 - piled));
    return { top, thick: Math.max(0.15, 1 + TORN * torn * (patches - 0.5)) * shallow * come };
  }

  /** Light that is lost per metre at a place on the map, `y` metres above the sea. */
  lossAt(x: number, y: number, z: number): number {
    if (!(this.loss > 0) || y > this.highest) return 0;
    const { top, thick } = this.at(x, z);
    return this.loss * thick * profile((top - y) / SOFT + 0.5);
  }

  /** The most of it at a place and on all sides of it: whoever wants to know how far one sees there looks through both. */
  thickest(x: number, y: number, z: number): number {
    return Math.max(...ROUND.map(([east, south]) => this.lossAt(x + east * AHEAD, y, z + south * AHEAD)));
  }

  /** How thick the fog above a place is, straight up, as an optical depth. */
  above(x: number, y: number, z: number): number {
    if (!(this.loss > 0) || y > this.highest) return 0;
    const { top, thick } = this.at(x, z);
    return this.loss * thick * SOFT * profileSum((top - y) / SOFT + 0.5);
  }

  /** How far one skims through the uneven top at most, metres, with fog of this optical depth above the eyes: from deep inside one does not get there. */
  skims(depth: number): number {
    return PIECES.skims * Math.exp(-2 * depth);
  }

  /**
   * Share of light that gets through the bank from a point `far` metres away to the eye, along `look`, which is one unit long. This adds up in the same
   * `pieces` as the shaders do (fogBank in bank.glsl.ts).
   */
  open(eye: Point, look: Point, far: number, pieces = 8): number {
    const { loss, highest, lowest } = this;
    if (!(loss > 0)) return 1;
    let [from, to] = [0, far];
    if (eye.y > highest) {
      if (look.y >= 0) return 1;
      from = (highest - eye.y) / look.y;
    } else if (look.y > 0) to = Math.min(to, (highest - eye.y) / look.y);
    if (to <= from) return 1;
    const { longer, deep, last } = PIECES;
    const rest = look.y < 0 ? eye.y + look.y * from - lowest : highest - eye.y;
    const skims = clamp(rest / Math.max(Math.abs(look.y), 1e-4), 0, this.skims(this.above(eye.x, eye.y, eye.z)));
    let each = ((deep / loss + skims) * (longer - 1)) / (longer ** pieces - 1);
    let depth = 0;
    const at = (t: number) => this.at(eye.x + look.x * t, eye.z + look.z * t);
    const under = (top: number, t: number) => (top - eye.y - look.y * t) / SOFT + 0.5;
    for (let k = 0, a = from, start = at(from); k <= pieces && a < to; k++, each *= longer) {
      const b = k < pieces ? Math.min(a + each, to) : to;
      const stop = at(k < pieces ? b : Math.min(b, a + last));
      const [ua, ub] = [under(start.top, a), under(stop.top, b)];
      depth += loss * 0.5 * (start.thick + stop.thick) * (b - a) * (Math.abs(ub - ua) > 0.05 ? (profileSum(ub) - profileSum(ua)) / (ub - ua) : profile((ua + ub) / 2));
      [a, start] = [b, stop];
    }
    return Math.exp(-depth);
  }

  /**
   * Level metres after which one sees nothing any more along a line that climbs `slope` metres for every level metre to the `east` and to the `south` (one unit
   * long together): where the fog on it has reached an optical `depth`. Infinite if it leaves the fog before that, or is longer than `most`.
   */
  ends(eye: Point, east: number, slope: number, south: number, depth: number, most: number): number {
    const { loss, highest } = this;
    if (!(loss > 0)) return Infinity;
    let t = eye.y > highest ? (highest - eye.y) / slope : 0;
    if (t < 0 || slope === 0 && eye.y > highest) return Infinity;
    const longer = Math.hypot(1, slope);
    for (let left = depth, step = LINE.first; t < most; step *= LINE.longer) {
      const y = eye.y + slope * t;
      if (y > highest && slope >= 0) return Infinity;
      const middle = t + step / 2;
      const { top, thick } = this.at(eye.x + east * middle, eye.z + south * middle);
      const [ua, ub] = [(top - y) / SOFT + 0.5, (top - y - slope * step) / SOFT + 0.5];
      const more = loss * thick * step * longer * (Math.abs(ub - ua) > 0.05 ? (profileSum(ub) - profileSum(ua)) / (ub - ua) : profile((ua + ub) / 2));
      if (more >= left) return t + (step * left) / more;
      left -= more;
      t += step;
    }
    return Infinity;
  }

  private piledUp(x: number, z: number): number {
    const { shares, columns, rows, cell, x0, z0 } = this.piles;
    return smoothLook(shares, columns, rows, (x - x0) / cell, (z - z0) / cell);
  }

  private ground(x: number, z: number): number {
    const { heights, columns, rows, step, x0, z0 } = this.hills;
    return smoothLook(heights, columns, rows, (x - x0) / step, (z - z0) / step);
  }
}

/** How much high land there is around every place. */
function around(hills: Hills): FogBank['piles'] {
  const columns = Math.max(2, Math.floor(hills.columns / COARSE));
  const rows = Math.max(2, Math.floor(hills.rows / COARSE));
  const cell = hills.step * COARSE;
  const high = new Float32Array(columns * rows);
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < columns; c++, k++) {
    let sum = 0;
    for (let j = 0; j < COARSE; j++) for (let i = 0; i < COARSE; i++) {
      sum += hills.heights[Math.min(hills.rows - 1, r * COARSE + j) * hills.columns + Math.min(hills.columns - 1, c * COARSE + i)]!;
    }
    high[k] = clamp((sum / COARSE ** 2 - HIGH[0]) / (HIGH[1] - HIGH[0]), 0, 1);
  }
  const reach = Math.ceil((2.5 * AROUND) / cell);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-(((i - reach) * cell) ** 2) / (2 * AROUND ** 2)));
  const all = weights.reduce((a, b) => a + b, 0);
  /** Along one of the two axes, and then along the other: `next` is from one number to the next on it, and `count` how many there are. */
  const blurred = (from: Float32Array, next: number, count: number): Float32Array => {
    const into = new Float32Array(from.length);
    for (let k = 0; k < from.length; k++) {
      const place = Math.floor(k / next) % count;
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += weights[i + reach]! * from[k + (clamp(place + i, 0, count - 1) - place) * next]!;
      into[k] = sum / all;
    }
    return into;
  };
  const half = ((COARSE - 1) / 2) * hills.step; // from the first height of a cell to its middle
  return { shares: blurred(blurred(high, 1, columns), columns, rows), columns, rows, cell, x0: hills.x0 + half, z0: hills.z0 + half };
}

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * The same for shaders. `bankField(place, grain)`: height of the top at a map position and how thick the fog is there, for a picture with pixels of `grain`
 * metres. `bankTop(place, grain)`: only the first.
 */
export const BANK_FIELD_GLSL = /* glsl */ `
${SMOOTH_LOOK_GLSL}
uniform sampler2D bankNoise;  // see fogNoise.ts
uniform sampler2D bankPiles;  // share of high land around
uniform vec4 bankPilesFrame;  // from a map position to one on that picture: offset and scale
uniform vec4 bankNow;         // how much of it has come, height of the top in front of mountains, how torn it is, light lost per metre
uniform vec2 bankDrift;
float bankNoiseAt(vec2 place, float size, float grain, int channel) {
  return textureLod(bankNoise, (place - bankDrift) / size, log2(max(grain * ${f(256)} / size, 1.0)))[channel];
}
float bankLook(sampler2D map, vec2 at) {
  vec2 low;
  vec4 p = smoothPlaces(at, vec2(textureSize(map, 0)), low);
  return smoothMix(textureLod(map, p.xy, 0.0), textureLod(map, p.zy, 0.0), textureLod(map, p.xw, 0.0), textureLod(map, p.zw, 0.0), low).r;
}
float bankPiled(vec2 place) { return smoothstep(${f(PILED[0])}, ${f(PILED[1])}, bankLook(bankPiles, (place + bankPilesFrame.xy) * bankPilesFrame.zw)); }
float bankTop(vec2 place, float grain) {
  float relief = ${f(RELIEF.swells)} * (bankNoiseAt(place, ${f(SIZES.swells)}, grain, 1) - 0.5)
    + ${f(RELIEF.lumps)} * (bankNoiseAt(place, ${f(SIZES.lumps)}, grain, 2) - 0.5)
    + ${f(RELIEF.fine)} * (bankNoiseAt(place, ${f(SIZES.fine)}, grain, 3) - 0.5);
  return mix(${f(RISES)}, bankNow.y * mix(${f(OPEN)}, 1.0, bankPiled(place)), bankNow.x) + relief * mix(0.4, 1.0, bankNow.x);
}
vec2 bankField(vec2 place, float grain) {
  float top = bankTop(place, grain);
  float patches = bankNoiseAt(place, ${f(SIZES.patches)}, grain, 0);
  float shallow = mix(${f(SHALLOW.left)}, 1.0, smoothstep(${f(SHALLOW.from)}, ${f(SHALLOW.to)}, top - bankLook(hillMap, (place + hillFrame.xy) * hillFrame.zw)));
  float come = smoothstep(1.0 - 1.35 * bankNow.x, 1.35 - 1.35 * bankNow.x, 0.75 * patches + 0.25 * (1.0 - bankPiled(place)));
  return vec2(top, max(0.15, 1.0 + ${f(TORN)} * bankNow.z * (patches - 0.5)) * shallow * come);
}`;

/** `profile` and `profileSum` for shaders. */
export const PROFILE_GLSL = /* glsl */ `
const float BANK_MOST = ${f(PROFILE.most)}, BANK_LEAST = ${f(PROFILE.least)}, BANK_FALLS = ${f(PROFILE.falls)};
// The same as profile() and profileSum(), but without a branch: each one doubles the ways through the loop in bank.glsl.ts, and Direct3D follows them all. With branches it needed 8 to 30 seconds for
// every shader of the game on Windows, and the picture stood still meanwhile.
float bankProfile(float u) {
  float v = clamp(u, 0.0, 1.0);
  return BANK_MOST * v * v * (3.0 - 2.0 * v) - (BANK_MOST - BANK_LEAST) * (1.0 - exp(-max(u - 1.0, 0.0) / BANK_FALLS));
}
float bankSum(float u) {
  float v = clamp(u, 0.0, 1.0), w = max(u - 1.0, 0.0);
  return BANK_MOST * v * v * v * (1.0 - 0.5 * v) + BANK_LEAST * w + (BANK_MOST - BANK_LEAST) * BANK_FALLS * (1.0 - exp(-w / BANK_FALLS));
}`;
