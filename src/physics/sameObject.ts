/**
 * The physics engine wraps every answer in an object of its own, and has the garbage collector watch over that in case nobody gives it back. The steel under a 4x4 on rocks asks about a thousand faces of the
 * ground in a frame, most of which it does not touch at all: to wrap them would take three times as long as all the rest that it does, and leave more garbage behind than any other part of the game.
 *
 * Here the engine learns to use one object again for all answers of a kind. It may, because nobody ever holds two of them: each is read and given back at once, by the engine's own code as well as by
 * RayCaster.ts.
 */
import RAPIER from '@dimforge/rapier3d-compat';

/** A kind of answer in the generated code of the engine, which puts an object round an address in its memory. */
interface Kind { readonly prototype: object; __wrap?: (address: number) => object }

function useAgain(answer: object): void {
  const kind = answer.constructor as unknown as Kind;
  if (!kind.__wrap) return; // another version of the engine: all works as before, and sameObject.test.ts tells
  const one = Object.create(kind.prototype) as { __wbg_ptr: number };
  kind.__wrap = (address) => {
    one.__wbg_ptr = address;
    return one;
  };
}

/** Once, when the engine has been loaded: asks a little world for one answer of each kind that the game wants many times in a frame. */
export function answerWithSameObjects(): void {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const [a, b] = [0, 1].map(() => world.createCollider(RAPIER.ColliderDesc.ball(1), world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()))) as [RAPIER.Collider, RAPIER.Collider];
  world.step();
  const { broadPhase, narrowPhase, bodies, colliders } = world;
  const [from, way] = [RAPIER.VectorOps.intoRaw({ x: 0, y: 9, z: 0 }), RAPIER.VectorOps.intoRaw({ x: 0, y: -1, z: 0 })];
  const pair = narrowPhase.raw.contact_pair(a.handle, b.handle)!;
  const face = pair.contactManifold(0)!;
  const hit = broadPhase.raw.castRayAndGetNormal(narrowPhase.raw, bodies.raw, colliders.raw, from, way, 9, false, 0, undefined, undefined, undefined, undefined as never)!;
  for (const answer of [pair, face, hit]) {
    useAgain(answer);
    answer.free();
  }
  from.free();
  way.free();
  world.free();
}
