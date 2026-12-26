/**
 * Where rain water stands on the road, and how deep. A puddle belongs to its place: tyres, spray and the eye find the same one there every time.
 *
 * Two things decide. How much water can gather is worked out once for every station of the road, from its shape: much where it is nearly level across, as on the
 * way into a banked bend, at its low points, and along the lower edge of the asphalt, where the gravel holds the water back; little where it falls away to the
 * side, and in bends that are taken fast. And noise says which spots lie a little lower than others. Wheels have worn two tracks into each lane, which
 * lie lower too. The water fills all that from the bottom up as the rain goes on.
 *
 * How deep they are at most, and how many, stands in config/physics.ts. The numbers here tell how the shape of the road makes them.
 *
 * PUDDLE_GLSL is the same formula for shaders. Whoever changes one of them changes the other: tests/unit/puddles.test.ts compares the two.
 */
import { PHYSICS } from '../config/physics';
import { cloudyNoise, NOISE_SIZE } from '../core/noise';
import { clamp, lerp, MPS_TO_MPH, smoothstep } from '../core/math';
import type { RoadPath } from './RoadPath';

/** Metres from the middle of the road to the middle of a lane, and from there to each of the two tracks that wheels have worn into it. */
export const WHEEL_PATHS = { lane: 1.75, wheel: 0.82 } as const;
/** Half the width of such a track, metres. */
const TRACK = 0.36;
/** Metres from the edge of the asphalt, positive outwards: water gathers along it between the first two, and gravel takes over between the last two. */
const EDGE = [-0.9, -0.2, 0.1, 0.6] as const;
/** On the gravel puddles end this far before its outer edge, metres, where it falls away into the landscape. */
const RIM = 1.2;

/**
 * The noise repeats after so many metres along and across the road, and moves aside by one whole repeat in the third, so that nothing comes again. It begins at
 * this share of its length: from there on both lanes get some large puddles.
 */
const REPEATS = { along: 128, across: 32, slant: 1000, begins: 5 / 32 } as const;
/** Shares of the broad, the medium and the fine blotches in it, and how much stronger than that it is. */
const BLOTCHES = { broad: 0.62, medium: 0.33, fine: 0.05, gain: 1.3 } as const;
/** Millimetres between the lowest and the highest spots of the asphalt, and the share of it that the wheel tracks make. */
const RELIEF = 44;
const WORN = 0.25;
/** Bridges are level lengthways and have drains: nothing but a film stands there, millimetres. A road without puddles has none of that either. */
const film = (): number => PHYSICS.water.puddles.onBridge * Math.min(1, PHYSICS.water.puddles.many);

/**
 * How much water gathers at a place along the road, 0 to 1. First in the wheel tracks of the left and of the right lane, then along the left and the right
 * edge of the asphalt, then on the gravel to the left and to the right.
 */
export type Fill = [number, number, number, number, number, number];
const FILLS = 6;

export class Puddles {
  /** Six numbers for each station, as in Fill. */
  readonly fills: Float32Array;

  private constructor(private readonly road: RoadPath) {
    this.fills = gather(road);
  }

  /** There is one of these for each road. */
  static on(road: RoadPath): Puddles {
    let puddles = known.get(road);
    if (!puddles) known.set(road, (puddles = new Puddles(road)));
    return puddles;
  }

  /** How much water gathers at `s`. For a shader these go with every row of the road's mesh. */
  at(s: number, out: Fill = [0, 0, 0, 0, 0, 0]): Fill {
    const { fills, road } = this;
    const f = clamp(s / road.spacing, 0, road.count - 1);
    const i = Math.min(Math.floor(f), road.count - 2);
    for (let k = 0; k < FILLS; k++) out[k] = lerp(fills[i * FILLS + k]!, fills[(i + 1) * FILLS + k]!, f - i);
    return out;
  }

  /** Millimetres of water that stand at a place on the road or on the gravel beside it, above the stones in the asphalt. `full` is Conditions.puddles, 0 to 1. */
  depth(s: number, d: number, full: number): number {
    if (full <= 0) return 0;
    const { road } = this;
    const left = d < 0;
    const paved = road.value(left ? 'paved_l' : 'paved_r', s);
    const level = puddleLevel(noiseAt(s, d), d, paved, road.value(left ? 'gravel_l' : 'gravel_r', s), this.at(s, fill), road.isBridge(s) ? 1 : 0, full);
    const { deepest, onGravel } = PHYSICS.water.puddles;
    return clamp(level, 0, deepest * lerp(1, onGravel, smoothstep(EDGE[2], EDGE[3], Math.abs(d) - paved)));
  }
}

const known = new WeakMap<RoadPath, Puddles>();
const fill: Fill = [0, 0, 0, 0, 0, 0];

/**
 * Millimetres of water above a spot, or less than 0 where so much of the ground stands out of it. `paved` and `gravel` are the distances of those edges from
 * the middle of the road.
 */
function puddleLevel(noise: number, d: number, paved: number, gravel: number, into: Fill, bridge: number, full: number): number {
  const side = Math.abs(d);
  const k = d < 0 ? 0 : 1;
  const track = Math.exp(-(((Math.abs(side - WHEEL_PATHS.lane) - WHEEL_PATHS.wheel) / TRACK) ** 2));
  const edge = smoothstep(EDGE[0], EDGE[1], side - paved);
  const loose = smoothstep(EDGE[2], EDGE[3], side - paved);
  const hollow = lerp(noise, Math.max(track, edge * (1 - loose)), WORN);
  const water = lerp(lerp(into[k]!, into[k + 2]!, edge), into[k + 4]! * smoothstep(0, RIM, gravel - side), loose);
  const risen = full * (2 - full); // the fuller the hollows are, the more runs over
  return Math.max((hollow - 1 + water * risen) * RELIEF * lerp(1, PHYSICS.water.puddles.onGravel, loose), film() * risen * bridge);
}

/** How low a spot lies compared with those around it, 1 at the lowest there is. This is how a graphics card reads a texture that is smoothed and repeats. */
function noiseAt(s: number, d: number): number {
  const data = cloudyNoise();
  const u = (s / REPEATS.along + REPEATS.begins) * NOISE_SIZE - 0.5;
  const v = (d / REPEATS.across + s / REPEATS.slant) * NOISE_SIZE - 0.5;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const texel = (column: number, row: number): number => {
    const k = ((row & (NOISE_SIZE - 1)) * NOISE_SIZE + (column & (NOISE_SIZE - 1))) * 4;
    return (BLOTCHES.broad * data[k]! + BLOTCHES.medium * data[k + 2]! + BLOTCHES.fine * data[k + 3]!) / 255;
  };
  const near = lerp(texel(i, j), texel(i + 1, j), u - i);
  return Math.min(1, 0.5 + BLOTCHES.gain * (lerp(near, lerp(texel(i, j + 1), texel(i + 1, j + 1), u - i), v - j) - 0.5));
}

/** A number as the shader's language wants it. */
const glsl = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * For the shader of the road. `noise` is the texture of world/road/noiseTexture.ts, `d` metres to the right of the middle, `s` metres from the start of the
 * route, `paved` and `gravel` metres from the middle to those edges on this side, `hard` and `soft` the first four and the last two numbers of
 * Puddles.at(s), `bridge` 1 on a deck, `full` wetNow.y. Gives millimetres of water, or less than 0 where so much of the ground stands out of it. The
 * deepest there is stands in physics.ts.
 */
export const PUDDLE_GLSL = /* glsl */ `
/** Where a place on the road is in the noise. */
vec2 puddlePlace(float d, float s) { return vec2(s / ${glsl(REPEATS.along)} + ${glsl(REPEATS.begins)}, d / ${glsl(REPEATS.across)} + s / ${glsl(REPEATS.slant)}); }
float puddleLevel(sampler2D noise, float d, float s, float paved, float gravel, vec4 hard, vec2 soft, float bridge, float full) {
  vec4 blotches = texture(noise, puddlePlace(d, s));
  float low = min(1.0, 0.5 + ${glsl(BLOTCHES.gain)} * (${glsl(BLOTCHES.broad)} * blotches.r + ${glsl(BLOTCHES.medium)} * blotches.b + ${glsl(BLOTCHES.fine)} * blotches.a - 0.5));
  float side = abs(d);
  float across = (abs(side - ${glsl(WHEEL_PATHS.lane)}) - ${glsl(WHEEL_PATHS.wheel)}) / ${glsl(TRACK)};
  float edge = smoothstep(${glsl(EDGE[0])}, ${glsl(EDGE[1])}, side - paved);
  float loose = smoothstep(${glsl(EDGE[2])}, ${glsl(EDGE[3])}, side - paved);
  float hollow = mix(low, max(exp(-across * across), edge * (1.0 - loose)), ${glsl(WORN)});
  float onAsphalt = mix(d < 0.0 ? hard.x : hard.y, d < 0.0 ? hard.z : hard.w, edge);
  float water = mix(onAsphalt, (d < 0.0 ? soft.x : soft.y) * smoothstep(0.0, ${glsl(RIM)}, gravel - side), loose);
  float risen = full * (2.0 - full);
  return max((hollow - 1.0 + water * risen) * ${glsl(RELIEF)} * mix(1.0, ${glsl(PHYSICS.water.puddles.onGravel)}, loose), ${glsl(film())} * risen * bridge);
}`;

/** What gathers, 0 to 1: in the wheel tracks where the road is level and where it is not, along the edge, on gravel that is level, and what a low point adds. */
const GATHERS = { level: 0.36, elsewhere: 0.09, edge: 0.42, gravel: 0.54, low: 0.2 } as const;
/** On a slope along the road the water runs on instead of standing: this share of it stays, on the steepest gravel to the side as well. */
const RUNS_ON = { tracks: 0.6, edge: 0.5, gravel: 0.65 } as const;
/** What comes to the edge from this lane alone. The rest comes from the other lane where the whole road leans this way. */
const OWN = 0.8;
/**
 * Slopes across the road, metres per metre outwards, or steepness of either kind. Between the first and the second of each pair one thing turns into the other: from
 * `level` to one that sheds its water; from a low point that `holds` water in its wheel tracks to one that does not; from a lane that falls `out`wards, and
 * leads its water to the edge, to one that rises; to a road that leans `over` as a whole; and from gravel that is level to gravel that falls away.
 */
const SLOPES = { level: [0.004, 0.016], holds: [0.01, 0.03], out: [-0.002, 0.008], over: [0, 0.01], gravel: [0.01, 0.07] } as const;
/** The same along the road. */
const GRADE = [0.004, 0.05] as const;
/** A low point: the road so many metres before and behind is higher by this much, metres, from the first number on. */
const LOW = { metres: 40, higher: [0.2, 0.8], grade: [0.004, 0.014] } as const;
/**
 * People take bends with a sideways pull of up to `corners`, m/s^2, if the speed limit lets them. A bend counts as a fast one if it pulls so hard, g, at so
 * many m/s. Only the share `keeps` of the water gathers there.
 */
const FAST = { corners: 2.9, pull: [0.08, 0.2], speed: [11, 18], keeps: 0.4 } as const;
/** The numbers are evened out over so many stations, or puddles would begin and end at a line across the road; and they end so many stations before a bridge. */
const EVENS = 4;
const DRY_BEFORE = 4;

/** Works out for every station of the road how much water gathers there. */
function gather(road: RoadPath): Float32Array {
  const { count, spacing, ch } = road;
  const raw = new Float32Array(count * FILLS);
  const { many } = PHYSICS.water.puddles;
  const within = (i: number): number => clamp(i, 0, count - 1);
  const { gravity } = PHYSICS.world;
  const reach = Math.round(LOW.metres / spacing);
  for (let i = 0; i < count; i++) {
    const { grade, curvature } = road.at(i * spacing);
    const steep = smoothstep(...GRADE, Math.abs(grade));
    const stays = (share: number): number => lerp(1, share, steep);
    const higher = (ch.y[within(i - reach)]! + ch.y[within(i + reach)]!) / 2 - ch.y[i]!;
    const low = GATHERS.low * smoothstep(...LOW.higher, higher) * (1 - smoothstep(...LOW.grade, Math.abs(grade)));
    const bend = Math.max(Math.abs(curvature), 1e-5);
    const speed = Math.min(ch.limit[i]! / MPS_TO_MPH, Math.sqrt(FAST.corners / bend));
    const fast = smoothstep(...FAST.pull, (speed * speed * bend) / gravity) * smoothstep(...FAST.speed, speed);
    for (const [k, mine, other, gravel] of [[0, ch.slope_l, ch.slope_r, ch.gslope_l], [1, ch.slope_r, ch.slope_l, ch.gslope_r]] as const) {
      const slope = mine[i]!;
      const level = GATHERS.level * (1 - smoothstep(...SLOPES.level, Math.abs(slope))) * stays(RUNS_ON.tracks);
      const tracks = Math.max(GATHERS.elsewhere, level) + low * (1 - smoothstep(...SLOPES.holds, Math.abs(slope)));
      const comes = (1 - smoothstep(...SLOPES.out, slope)) * lerp(OWN, 1, smoothstep(...SLOPES.over, other[i]!));
      raw[i * FILLS + k] = many * tracks * lerp(1, FAST.keeps, fast);
      raw[i * FILLS + 2 + k] = many * comes * (GATHERS.edge * stays(RUNS_ON.edge) + low);
      raw[i * FILLS + 4 + k] = many * GATHERS.gravel * lerp(1, RUNS_ON.gravel, smoothstep(...SLOPES.gravel, Math.abs(gravel[i]!)));
    }
  }
  const out = new Float32Array(count * FILLS);
  for (let i = 0; i < count; i++) {
    let away = DRY_BEFORE; // stations to the nearest bridge
    for (let k = -DRY_BEFORE; k <= DRY_BEFORE; k++) if (ch.bridge[within(i + k)]! > 0.5) away = Math.min(away, Math.abs(k));
    for (let c = 0; c < FILLS; c++) {
      let sum = 0;
      for (let k = -EVENS; k <= EVENS; k++) sum += (EVENS + 1 - Math.abs(k)) * raw[within(i + k) * FILLS + c]!;
      out[i * FILLS + c] = (sum / (EVENS + 1) ** 2) * (away / DRY_BEFORE);
    }
  }
  return out;
}
