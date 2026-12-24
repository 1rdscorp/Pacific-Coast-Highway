/**
 * The last couple of metres between the gravel beside the road and the natural ground. The road mesh draws this
 * strip; plants, cameras and shadows ask here how high it is.
 */
import { smoothstep } from '../core/math';
import type { RoadPath } from './RoadPath';

/**
 * Metres past the shoulder where its gravel gives way to the landscape. At the foot of a bank it ends sooner, because loose
 * stone does not climb one: from the first slope (metres of climb per metre) on less, from the second on all the way.
 */
export const GRAVEL = { edge: 2.2, atBank: 1.2, bank: [0.35, 0.8] } as const;
/** The strip rides this far above ground it lies on, so the two never flicker through each other. */
export const LIFT = 0.025;
/** Between these distances past the gravel it leaves its own smooth curve and hugs the ground. */
const HUG_FROM = 1.0;
const HUG_FULL = 1.7;
/** Fall of the ground just beyond the gravel, metres per metre, as graded by tools/map. */
const RIM_FALL = 0.05;

/**
 * Height of the strip `out` metres past the gravel, where the terrain is at height `ground`. `edge` is the height
 * of the gravel's edge and `outer` that of the ground `reach` metres further out.
 */
export function vergeHeight(edge: number, outer: number, out: number, reach: number, ground: number): number {
  const lying = ground + LIFT;
  const hug = smoothstep(HUG_FROM, HUG_FULL, out);
  return Math.max(vergeCurve(edge, outer, out, reach), lying) * (1 - hug) + lying * hug;
}

/**
 * Level with the gravel at first, then bending towards the natural slope. tools/map grades the terrain with the
 * same curve, so this fits the 1 m survey to a few centimetres.
 */
export function vergeCurve(edge: number, outer: number, out: number, reach: number): number {
  return edge - RIM_FALL * out + ((outer - edge + RIM_FALL * reach) * bend(out)) / bend(reach);
}
/**
 * Height `beyond` metres past the gravel on one side of the road (-1 left, 1 right). `ground` is the terrain there;
 * without it you get the strip's own smooth curve, which is right close to the gravel.
 */
export function besideRoad(road: RoadPath, s: number, side: number, beyond: number, ground?: number): number {
  const edge = road.height(s, side * road.edge(s, side));
  if (road.isBridge(s)) return edge; // the strip's data there is the canyon floor
  const outer = road.value(side < 0 ? 'verge_l' : 'verge_r', s);
  return ground === undefined ? vergeCurve(edge, outer, beyond, road.verge) : vergeHeight(edge, outer, beyond, road.verge, ground);
}

const bend = (out: number): number => smoothstep(0.5, 5.5, out) * (0.6 + 0.2 * out);
