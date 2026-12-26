/**
 * What the ground is like right beside the asphalt. On most of this coast grass and herbs grow up to it, and only a strip of a foot or two is bare. Wide gravel lies
 * where people stop, and loose stones at the foot of steep banks. The road, the land, the plants and the tyres ask here, so that they agree.
 */
import { clamp, lerp, smoothstep } from '../core/math';
import type { RoadPath } from './RoadPath';
import type { Surface } from './types';
import { GRAVEL } from './vergeShape';

/** A shoulder as wide as the first number, metres, is overgrown except for a strip along the asphalt. One as wide as the second is a place to stop. */
const SHOULDER = [1.0, 2.2] as const;
/** Metres of bare ground beside the asphalt where the rest is overgrown, on average. */
const STRIP = 0.45;
/** What a place is like holds for some way: the numbers are evened out over so many metres to either side. */
const EVEN = 8;

const known = new WeakMap<RoadPath, [left: Float32Array, right: Float32Array]>();

/** 1 where the ground beside the road is bare gravel all the way to the land, 0 where plants grow close to the asphalt. `side` is -1 on the left, 1 on the right. */
export function bareBeside(road: RoadPath, s: number, side: number): number {
  let both = known.get(road);
  if (!both) known.set(road, (both = [measure(road, -1), measure(road, 1)]));
  const bare = both[side < 0 ? 0 : 1];
  const f = clamp(s / road.spacing, 0, road.count - 1);
  const i = Math.min(Math.floor(f), road.count - 2);
  return lerp(bare[i]!, bare[i + 1]!, f - i);
}

/** Metres from the middle of the road to where plants begin, on average. Infinite where there are none. */
export function growsFrom(road: RoadPath, s: number, side: number): number {
  return bareBeside(road, s, side) > 0.5 ? Infinity : road.value(side < 0 ? 'paved_l' : 'paved_r', s) + STRIP;
}

/** What a tyre stands on at `d` metres from the middle of the road, on the shoulder or on the strip that joins it to the land. */
export function besideAsphalt(road: RoadPath, s: number, d: number): Extract<Surface, 'gravel' | 'dirt' | 'grass'> {
  const grows = growsFrom(road, s, d);
  if (grows === Infinity) return 'gravel';
  return Math.abs(d) < grows ? 'dirt' : 'grass';
}

function measure(road: RoadPath, side: -1 | 1): Float32Array {
  const left = side < 0;
  const { count, spacing, ch, verge } = road;
  const [paved, gravel, outer, slope, beyond] = left
    ? [ch.paved_l, ch.gravel_l, ch.verge_l, ch.slope_l, ch.gslope_l] : [ch.paved_r, ch.gravel_r, ch.verge_r, ch.slope_r, ch.gslope_r];
  const raw = Float32Array.from({ length: count }, (_, i) => {
    const width = gravel[i]! - paved[i]!;
    const edge = ch.y[i]! + slope[i]! * paved[i]! + beyond[i]! * width;
    return Math.max(smoothstep(...SHOULDER, width), smoothstep(...GRAVEL.bank, (outer[i]! - edge) / verge));
  });
  const reach = Math.round(EVEN / spacing);
  return raw.map((_, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += raw[clamp(i + k, 0, count - 1)]!;
    return sum / (2 * reach + 1);
  });
}
