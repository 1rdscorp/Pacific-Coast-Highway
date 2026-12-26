/**
 * Which kind of rock is where. Every map section tells what it is like along its road (`rocks` in section.json), and between two places one kind turns into the other.
 * The ground's shader and the rock faces with real shapes (world/rocks) both go by it.
 */
import type { RoadPath } from '../../map/RoadPath';
import type { RockStop, SectionManifest } from '../../map/types';
import { num } from './glsl';
import { LAND_GLSL } from './landNumbers';

/** Shares of angular blocks, large slabs between joints, and crumbling rock, in the order of the colours of relief.webp. */
export type Kind = RockStop['kind'];

/** For map sections of which nobody has said anything. */
const ANYWHERE: readonly RockStop[] = [{ s: 0, kind: [0.5, 0.3, 0.2] }];
/** Most stretches of a map section. */
export const MOST_STOPS = 8;

/** The same by the way of the map from north to south, for the places far from the road. This only works for a road that runs that way, as this coast does. */
export interface KindStop { z: number; kind: Kind }

export function kindsOf({ rocks = ANYWHERE }: Pick<SectionManifest, 'rocks'>, road: RoadPath): KindStop[] {
  return rocks.map(({ s, kind }) => ({ z: road.at(Math.min(s, road.length)).z, kind })).sort((a, b) => a.z - b.z);
}

export function kindAt(stops: readonly KindStop[], z: number): Kind {
  const k = stops.findIndex((stop) => stop.z > z);
  if (k <= 0) return stops[k < 0 ? stops.length - 1 : 0]!.kind;
  const [a, b] = [stops[k - 1]!, stops[k]!];
  const t = (z - a.z) / (b.z - a.z);
  return [0, 1, 2].map((q) => a.kind[q]! + (b.kind[q]! - a.kind[q]!) * t) as unknown as Kind;
}

/** Writes the stops into numbers for ROCK_KINDS_GLSL: the local z of each, then the shares of slabs and of crumbling rock. Unused rows lie far in the south. */
export function writeStops(stops: readonly KindStop[], originZ: number, out: Float32Array): void {
  const last = stops[stops.length - 1]!;
  for (let k = 0; k < MOST_STOPS; k++) {
    const { z, kind } = stops[k] ?? { z: last.z + 1e6 * (k + 1), kind: last.kind };
    out.set([z - originZ, kind[1], kind[2], 0], k * 4);
  }
}

/** For vertex shaders: shares of slabs and of crumbling rock at a local z. */
export const ROCK_KINDS_GLSL = /* glsl */ `
${LAND_GLSL}
vec2 rockKinds(float z) {
  vec2 kinds = landStop(0).yz;
  for (int k = 1; k < ${MOST_STOPS}; k++) kinds = mix(kinds, landStop(k).yz, clamp((z - landStop(k - 1).x) / max(landStop(k).x - landStop(k - 1).x, ${num(1)}), 0.0, 1.0));
  return kinds;
}`;
