/** Makes the loose rocks around the vehicle solid. They are laid out while you drive, so this keeps asking. */
import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import type { Rock } from '../world/rocks/scatter';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

/** What lies on the ground, as world/rocks/Rocks.ts knows it. */
export interface RockGround {
  /** Rocks within `reach` metres of a map position that measure at least `size` metres from the middle to the side, and all that wheels climb over on a trail. */
  near(x: number, z: number, reach: number, size: number): Iterable<Rock>;
  /** Corners of a shape one metre to each side: x, y, z, x, y, z... Null while its model has not arrived. */
  corners(shape: number): ArrayLike<number> | null;
  /** Some of those close by have not been laid out yet. */
  readonly missing?: boolean;
}

/** Rocks are solid within this distance of the vehicle, and let go of beyond the second one, metres. */
const REACH = 38;
const KEEP = 60;
/** Looks again after this many metres or updates, and in every one as long as rocks are missing: the scenery may have been made afresh around a vehicle that stands on one of them. */
const STEP = 5;
const PATIENCE = 40;
/** Rocks made solid in one update, nearest first: working out the outside of one takes about a tenth of a millisecond. */
const AT_ONCE = 6;
/** Stands in for a model that is missing: a flattened ball. */
const BALL = Array.from({ length: 26 }, (_, k) => {
  const [up, turn] = [Math.asin(Math.max(-1, Math.min(1, ((k % 5) - 2) / 2))), (k * 2.399963) % (2 * Math.PI)];
  return [Math.cos(up) * Math.cos(turn), 0.66 * Math.sin(up), Math.cos(up) * Math.sin(turn)];
}).flat();

export class RockColliders {
  private readonly bodies = new Map<string, { body: RAPIER.RigidBody; x: number; z: number }>();
  private waiting: Rock[] = [];
  private lookedX = Infinity;
  private lookedZ = Infinity;
  private updates = 0;
  /** At the last look nothing was missing. */
  private sure = false;

  constructor(private readonly physics: PhysicsWorld, private readonly rocks: RockGround) {}

  /** Call regularly with the vehicle's place on the map. Tells whether all rocks around it are solid. */
  update(x: number, z: number): boolean {
    if (!this.sure || Math.hypot(x - this.lookedX, z - this.lookedZ) > STEP || ++this.updates > PATIENCE) this.look(x, z);
    for (let k = 0; k < AT_ONCE && this.waiting.length; k++) {
      const rock = this.waiting.pop()!;
      const body = this.make(rock);
      if (body) this.bodies.set(name(rock), { body, x: rock.x, z: rock.z });
    }
    return this.sure && !this.waiting.length;
  }

  private look(x: number, z: number): void {
    this.lookedX = x;
    this.lookedZ = z;
    this.updates = 0;
    this.sure = !this.rocks.missing;
    for (const [key, r] of this.bodies) {
      if (Math.hypot(r.x - x, r.z - z) < KEEP) continue;
      this.physics.removeAtNextStep(r.body);
      this.bodies.delete(key);
    }
    this.waiting = [...this.rocks.near(x, z, REACH, PHYSICS.scenery.smallestRock)].filter((r) => !this.bodies.has(name(r)));
    this.waiting.sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z));
  }

  private make({ x, y, z, size, shape, turn: [i, j, k, w], climb }: Rock): RAPIER.RigidBody | null {
    const corners = this.rocks.corners(shape) ?? BALL;
    const hull = RAPIER.ColliderDesc.convexHull(Float32Array.from(corners, (v) => v * size));
    if (!hull) return null;
    const { world } = this.physics;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(this.physics.toLocalX(x), y, this.physics.toLocalZ(z)).setRotation({ x: i, y: j, z: k, w }));
    world.createCollider(hull.setDensity(0).setFriction(PHYSICS.scenery.groundFriction).setCollisionGroups(climb ? COLLIDES.ground : COLLIDES.barrier), body);
    return body;
  }

  dispose(): void {
    for (const r of this.bodies.values()) this.physics.removeAtNextStep(r.body);
    this.bodies.clear();
  }
}

const name = ({ x, z }: Rock): string => `${x.toFixed(2)} ${z.toFixed(2)}`;
