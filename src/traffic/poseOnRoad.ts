/** How a vehicle stands on the road: on the wheels of its first axle and of its last one. Everything is in MAP coordinates. */
import { Matrix4, type Quaternion, Vector3 } from 'three';
import { TRAFFIC_MODELS, type TrafficModelId } from '../config/trafficModels';
import { clamp, lerp } from '../core/math';
import type { Ground } from '../map/Ground';
import type { RoadPath, RoadPoint } from '../map/RoadPath';

/** Up to here from the centreline the road has the same slope from side to side, metres: it is asphalt everywhere. */
const LINE = 3.6;

/** What has one wheel behind the other stands on a strip of the ground that is so wide, metres. */
const SLIM = 0.3;
/** So far from its usual place a wheel goes up or down on its springs, metres. */
const TRAVELS = 0.12;

/** Something that stands on the road: metres along the route, and to the right of the centreline as seen along it. */
interface Standing { s: number; d: number }

/** Puts a model down in its lane, straight along the road. `s` and `d` belong to its origin (trafficModels.ts). Fills `at` and `turn`. */
export function poseOnRoad(road: RoadPath, model: TrafficModelId, s: number, d: number, way: 1 | -1, at: Vector3, turn: Quaternion): void {
  const { axles, track } = TRAFFIC_MODELS[model];
  const [first, last] = [axles[0]!, axles[axles.length - 1]!];
  road.offset(s + way * first, d, front);
  road.offset(s + way * last, d, rear);
  stand({ s, d }, track, road, null, rear, front, -last / (first - last), s, at, turn);
}

/**
 * Puts something down on two points of the road, with both ends and both sides on the asphalt, or on the `ground` beside it on the way into a side road. Its origin is `share` of the way from the rear point
 * to the front one, and `s` is about where that is along the route. Tells `it` where on the road it is. Gives the `twist` of the ground (types.ts).
 */
export function stand(it: Standing, track: readonly [front: number, rear: number], road: RoadPath, ground: Pick<Ground, 'height'> | null, from: Vector3, to: Vector3, share: number, s: number, at: Vector3, turn: Quaternion): number {
  const p = road.at(s, here);
  // near `p` the road is an arc: one question for all points is enough
  const [rear, front] = [place(p, from, spots[0]), place(p, to, spots[1])];
  it.s = lerp(rear.s, front.s, share);
  it.d = lerp(rear.d, front.d, share);
  left.set(to.z - from.z, 0, from.x - to.x).normalize();
  // how much the ground rises towards its left side
  let rise: number;
  let twist = 0;
  const [d, e] = [Math.abs(rear.d), Math.abs(front.d)];
  const width = Math.max(track[0], SLIM);
  if (Math.min(d, e) > width / 2 && Math.max(d, e) + width / 2 < LINE) {
    from.y = road.height(rear.s, rear.d);
    to.y = road.height(front.s, front.d);
    const slope = it.d > 0 ? road.value('slope_r', it.s) : -road.value('slope_l', it.s);
    rise = p.grade * (left.x * p.tx + left.z * p.tz) + slope * (left.z * p.tx - left.x * p.tz);
  } else {
    const [behind, before] = [rest(p, road, ground, from, Math.max(track[1], SLIM)), rest(p, road, ground, to, width)];
    const base = Math.hypot(to.x - from.x, to.z - from.z);
    const most = (4 * TRAVELS) / (width * base);
    rise = lerp(behind, before, share);
    if (share > 0) twist = clamp((before - behind) / base, -most, most);
  }
  ahead.copy(to).sub(from).normalize();
  left.y = rise;
  up.crossVectors(ahead, left).normalize();
  left.crossVectors(up, ahead);
  at.copy(from).lerp(to, share);
  turn.setFromRotationMatrix(basis.makeBasis(left, up, ahead));
  return twist;
}

/** Puts the middle of an axle down so that both of its wheels stand on the ground, and tells by how much that rises towards the left one for every metre. */
function rest(p: RoadPoint, road: RoadPath, ground: Pick<Ground, 'height'> | null, middle: Vector3, width: number): number {
  wheel.copy(middle).addScaledVector(left, width / 2);
  const one = height(road, ground, wheel, place(p, wheel, spots[0]));
  wheel.addScaledVector(left, -width);
  const other = height(road, ground, wheel, place(p, wheel, spots[0]));
  middle.y = (one + other) / 2;
  return (one - other) / width;
}

interface Spot { s: number; d: number }

/** On a side road inside a bend one comes to the middle of the arc, where all of its places meet: beyond this share of the radius they are not brought any closer together. */
const NARROW = 0.1;

function place(p: RoadPoint, { x, z }: Vector3, out: Spot): Spot {
  const along = (x - p.x) * p.tx + (z - p.z) * p.tz;
  const across = (z - p.z) * p.tx - (x - p.x) * p.tz;
  out.s = p.s + along / Math.max(NARROW, 1 - p.curvature * across);
  out.d = across - (p.curvature * along * along) / 2;
  return out;
}

const height = (road: RoadPath, ground: Pick<Ground, 'height'> | null, { x, z }: Vector3, { s, d }: Spot): number =>
  (ground && Math.abs(d) > road.edge(s, d) ? ground.height(x, z) : road.height(s, d));

const here = {} as RoadPoint;
const spots: [Spot, Spot] = [{ s: 0, d: 0 }, { s: 0, d: 0 }];
const [front, rear, wheel, left, ahead, up] = Array.from({ length: 6 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
const basis = new Matrix4();
