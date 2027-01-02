/**
 * Casts many short rays in a tick and leaves little behind for the garbage collector.
 *
 * `World.castRayAndGetNormal` makes half a dozen objects for every ray. Here the vectors go straight to the engine and are used again. It asks the same function of the engine, in the same way. One
 * object is left for every ray that meets something: the engine wraps its answer in it, and has the garbage collector watch over that, which is a third of what driving on a trail leaves behind.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { PhysicsWorld } from './PhysicsWorld';

export class RayCaster {
  /** What the last ray has met: how far along it, in lengths of the ray, the way the ground faces there, and the handle of the collider. */
  far = 0;
  readonly normal = new Vector3();
  on = 0;
  private readonly origin = RAPIER.VectorOps.intoRaw({ x: 0, y: 0, z: 0 });
  private readonly way = RAPIER.VectorOps.intoRaw({ x: 0, y: -1, z: 0 });
  private readonly three = new Float32Array(3);

  /** Whether a ray from `origin` along `way`, at most `far` times as long as that, meets the front of something. `groups` as for a collider; `except` is the body that casts it. */
  cast({ world: { broadPhase, narrowPhase, bodies, colliders } }: PhysicsWorld, origin: Vector3, way: Vector3, far: number, groups: number, except: RAPIER.RigidBody): boolean {
    const { three } = this;
    this.origin.x = origin.x; this.origin.y = origin.y; this.origin.z = origin.z;
    this.way.x = way.x; this.way.y = way.y; this.way.z = way.z;
    const hit = broadPhase.raw.castRayAndGetNormal(narrowPhase.raw, bodies.raw, colliders.raw, this.origin, this.way, far, false, 0, groups, undefined, except.handle, undefined as never);
    if (!hit) return false;
    hit.normal(three);
    this.far = hit.time_of_impact();
    this.on = hit.colliderHandle();
    hit.free();
    this.normal.set(three[0]!, three[1]!, three[2]!);
    return this.far > 1e-4 && way.dot(this.normal) < 0;
  }
}
