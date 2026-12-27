/**
 * Where a solid body stands on the road, in the words that traffic thinks in: from where to where along the road, and from where to where across it.
 *
 * One box per body. A tractor and its trailer are two, because a folded rig is not a rectangle, and the tail of a trailer cuts bends and sticks out when
 * it turns. Between its corners a long side is looked at every few metres: seen from a bend, the middle of a straight side is not where its ends are.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { RoadPath } from '../map/RoadPath';
import type { PhysicsWorld } from './PhysicsWorld';

/** The box around a body: its middle in the frame of the body, and its size, metres. A `VehicleBody` is one. */
export interface Outline { rigid: RAPIER.RigidBody; middle: { x: number; y: number; z: number }; width: number; height: number; length: number }

export interface Obstacle {
  /** Metres along the route, from the end nearer to its start. */
  from: number; to: number;
  /** Metres from the centreline, positive to the right as seen along the route: its left and its right side. */
  left: number; right: number;
  /** How fast its middle moves along the route and to the right, m/s. */
  along: number; across: number;
  /** It is the player's vehicle, or a trailer that is joined to it. */
  own?: boolean;
}

/** Points along each side are no further apart than this, metres, and the road is looked for within this distance of them. */
const STRIDE = 4;
const REACH = 32;

/** Fills `out`, or returns null if no part of the body is near the road. A body that is switched off stands where it is: it may have kept its speed. */
export function obstacle(body: Outline, road: RoadPath, physics: PhysicsWorld, out: Obstacle): Obstacle | null {
  const { rigid, middle, width, length } = body;
  at.copy(rigid.translation() as Vector3);
  turn.copy(rigid.rotation() as Quaternion);
  const steps = Math.max(1, Math.ceil(length / STRIDE));
  out.from = out.left = Infinity;
  out.to = out.right = -Infinity;
  for (let k = 0; k <= steps; k++) {
    for (const side of [0.5, -0.5]) {
      point.set(middle.x + side * width, middle.y, middle.z + (k / steps - 0.5) * length).applyQuaternion(turn).add(at);
      const place = road.locate(physics.toMapX(point.x), physics.toMapZ(point.z), REACH);
      if (!place) continue;
      out.from = Math.min(out.from, place.s);
      out.to = Math.max(out.to, place.s);
      out.left = Math.min(out.left, place.d);
      out.right = Math.max(out.right, place.d);
    }
  }
  if (out.from > out.to) return null;
  const { tx, tz } = road.at((out.from + out.to) / 2);
  const v = rigid.isEnabled() ? rigid.linvel() : STILL;
  out.along = v.x * tx + v.z * tz;
  out.across = -v.x * tz + v.z * tx;
  return out;
}

const STILL = { x: 0, z: 0 };
const at = new Vector3();
const point = new Vector3();
const turn = new Quaternion();
