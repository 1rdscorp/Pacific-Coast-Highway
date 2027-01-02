/**
 * Somebody takes the hook and walks ahead with it: what does he put the strap around? The best tree, boulder or post that he sees from the bumper, or none. Whoever lies on his side or roof also has a
 * steel stake with a blade, which digs itself into the ground the harder it is pulled: that can stand wherever it is needed.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { PHYSICS } from '../../config/physics';
import type { Surface } from '../../map/types';
import { clamp, lerp } from '../../core/math';
import { COLLIDES, type PhysicsWorld } from '../../physics/PhysicsWorld';
import type { VehicleContext, WinchAnchor } from '../Vehicle';
import type { Point } from './CableLine';

const { winch: N } = PHYSICS;
/** One straight ahead is better than one that lies to the side, metres for a full turn of one radian; and one so near that there is little to pull is worse, for every metre below `ROOM`. */
const STRAIGHT = 12;
const ROOM = 9;
const NEAR = 1.2;
/** His eyes are so far above the bumper, and where he puts it around something he stands so high above that, metres. In between he looks over the ground at every so many metres. */
const EYES = { here: 0.9, there: 0.7, every: 1 } as const;
/**
 * Where the stake goes: into ground that holds it, so far from the vehicle, metres, and so far to the side of straight ahead, radians. A bank that is steeper than `level` does not hold it: how much of its normal
 * points up. What is worse about a place, compared with a rise of 1 m per metre: that it lies down the hill, for each radian to the side, and for each metre that it is nearer or further than the first number.
 * The strap lies so high around it, and so thick it is, metres.
 */
const STAKE = { far: [9, 8, 7, 6, 5, 4, 10, 11], aside: [0, 0.25, -0.25, 0.5, -0.5], level: 0.7, down: 0.3, askew: 0.3, off: 0.03, strap: 0.12, radius: 0.03 } as const;
const HOLDS = new Set<Surface>(['dirt', 'grass', 'gravel', 'packed']);
/** What stands this close to either end does not hide the anchor: it is the anchor, or the bumper touches it, metres. */
const BESIDE = 0.3;

/**
 * `from` is where the cable leaves the vehicle, on the map, and `ahead` the way to look, level and one metre long. `bothWays`: behind him is as good. What is in `tried` he leaves out. Distances count along the
 * cable, without the strap, and nothing counts that is nearer than `least`.
 */
export function findAnchor(physics: PhysicsWorld, ctx: VehicleContext, from: Point, ahead: Vector3, bothWays: boolean, tried: readonly WinchAnchor[], least = N.reach[0]): WinchAnchor | null {
  const [, most] = N.reach;
  const rated: { anchor: WinchAnchor; cost: number }[] = [];
  for (const anchor of ctx.anchors?.(from.x, from.z, most + 2) ?? []) {
    if (tried.some((t) => t.x === anchor.x && t.z === anchor.z)) continue;
    to.set(anchor.x - from.x, anchor.y - from.y, anchor.z - from.z);
    const far = to.length() - anchor.radius - N.strap;
    const along = to.setY(0).normalize().dot(ahead);
    const aside = Math.acos(clamp(bothWays ? Math.abs(along) : along, -1, 1));
    if (far < least || far > most || aside > N.aside) continue;
    rated.push({ anchor, cost: far + STRAIGHT * aside ** 2 + NEAR * Math.max(0, ROOM - far) });
  }
  rated.sort((a, b) => a.cost - b.cost);
  return rated.find(({ anchor }) => sees(physics, ctx, from, anchor))?.anchor ?? null;
}

/**
 * Where he drives in the stake, looking the same way, or null if there is only rock, asphalt, water or a wall of earth. The more level the pull, the better; and with the choice of two sides (`bothWays`) it goes
 * rather up the hill than down, so that nothing rolls away. No nearer than `nearest`.
 */
export function driveIn(physics: PhysicsWorld, ctx: VehicleContext, from: Point, ahead: Vector3, bothWays: boolean, nearest: number): WinchAnchor | null {
  const here = ctx.ground.height(from.x, from.z, from.y + 1);
  let best: WinchAnchor | null = null;
  let least = Infinity;
  for (const way of bothWays ? [1, -1] : [1]) for (const far of STAKE.far) for (const aside of STAKE.aside) {
    if (far < nearest) continue;
    const [cos, sin] = [Math.cos(aside) * way * far, Math.sin(aside) * way * far];
    const [x, z] = [from.x + ahead.x * cos - ahead.z * sin, from.z + ahead.z * cos + ahead.x * sin];
    const ground = ctx.ground.sample(x, z, from.y + far);
    if (!ground || ground.water || !HOLDS.has(ground.surface) || ground.ny < STAKE.level) continue;
    const rise = (ground.height - here) / far;
    const cost = Math.abs(rise) + (rise < 0 ? STAKE.down : 0) + STAKE.askew * Math.abs(aside) + STAKE.off * Math.abs(far - STAKE.far[0]);
    if (cost >= least) continue;
    const stake: WinchAnchor = { x, y: ground.height + STAKE.strap, z, radius: STAKE.radius, what: 'stake' };
    if (sees(physics, ctx, from, stake)) [best, least] = [stake, cost];
  }
  return best;
}

/** Neither a hill nor anything that stands there is in the way. The cable may well run over a crest, as long as he sees what is behind it. */
function sees(physics: PhysicsWorld, { ground }: VehicleContext, from: Point, anchor: WinchAnchor): boolean {
  to.set(anchor.x - from.x, anchor.y - from.y, anchor.z - from.z);
  const far = to.length();
  to.divideScalar(far);
  const ray = new RAPIER.Ray({ x: physics.toLocalX(from.x) + to.x * BESIDE, y: from.y + to.y * BESIDE, z: physics.toLocalZ(from.z) + to.z * BESIDE }, to);
  if (physics.world.castRay(ray, Math.max(0, far - anchor.radius - 2 * BESIDE), true, undefined, COLLIDES.sight)) return false;
  for (let m = EYES.every; m < far - EYES.every; m += EYES.every) {
    const t = m / far;
    const sight = lerp(from.y + EYES.here, anchor.y + EYES.there, t);
    if (ground.height(lerp(from.x, anchor.x, t), lerp(from.z, anchor.z, t), sight + 1) > sight) return false;
  }
  return true;
}

const to = new Vector3();
