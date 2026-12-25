/**
 * Puts a vehicle together with the models in public/models, which somebody may have made in Blender. The player is told if they do not fit. And whatever else there
 * may be about them that the game cannot cope with, there is a vehicle in the end: plain shapes take their place.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { whatIsWrong, type ModelPlan } from './checkModel';
import type { VehicleContext } from './Vehicle';

/** `plans` says what each model has to fit, by its name in models.json. `build` gets the models in the same order, or null where a plain shape has to do. */
export async function putTogether<T>(
  physics: PhysicsWorld, { models, scene }: VehicleContext, plans: Readonly<Record<string, ModelPlan>>, build: (made: readonly (THREE.Group | null)[]) => T,
): Promise<T> {
  const ids = Object.keys(plans);
  const made = await Promise.all(ids.map((id) => models.get(id).catch(() => null))); // if one cannot be read, ModelLibrary has told the player
  const [things, bodies] = [new Set(scene.children), new Set(everyBody(physics).map(({ handle }) => handle))];
  try {
    const wrong = made.flatMap((model, k) => (model && whatIsWrong(model, plans[ids[k]!]!)) ?? []);
    const vehicle = build(made);
    if (wrong.length) models.complain(wrong.join(' ')); // together, because the second message would wipe out the first
    return vehicle;
  } catch (e) {
    // half a vehicle may be left
    for (const thing of [...scene.children]) if (!things.has(thing)) scene.remove(thing);
    for (const body of everyBody(physics)) if (!bodies.has(body.handle)) physics.world.removeRigidBody(body);
    models.refuse(ids, e);
    return build(ids.map(() => null));
  }
}

function everyBody({ world }: PhysicsWorld): RAPIER.RigidBody[] {
  const list: RAPIER.RigidBody[] = [];
  world.forEachRigidBody((body) => list.push(body));
  return list;
}
