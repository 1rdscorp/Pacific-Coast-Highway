/** Makes the trunks of the trees around the vehicle solid. Trees are planted while you drive, so this keeps asking. */
import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

export interface Trunk {
  /** The same for the same tree every time. */
  key: string;
  /** Foot of the trunk, map coordinates. */
  x: number; y: number; z: number;
  radius: number;
  /** Only the part a vehicle can reach has to be solid. */
  height: number;
}

/** Trunks are solid within this distance of the vehicle, and let go of beyond the second one, metres. */
const REACH = 45;
const KEEP = 70;
/** Looks again after this many metres or updates. */
const STEP = 6;
const PATIENCE = 30;

export class TreeColliders {
  private readonly bodies = new Map<string, { body: RAPIER.RigidBody; x: number; z: number }>();
  private lookedX = Infinity;
  private lookedZ = Infinity;
  private updates = 0;

  constructor(private readonly physics: PhysicsWorld, private readonly trunks: (x: number, z: number, reach: number) => Trunk[]) {}

  /** Call regularly with the vehicle's place on the map. */
  update(x: number, z: number): void {
    if (Math.hypot(x - this.lookedX, z - this.lookedZ) < STEP && ++this.updates < PATIENCE) return;
    this.lookedX = x;
    this.lookedZ = z;
    this.updates = 0;
    for (const [key, t] of this.bodies) {
      if (Math.hypot(t.x - x, t.z - z) < KEEP) continue;
      this.physics.removeAtNextStep(t.body);
      this.bodies.delete(key);
    }
    for (const t of this.trunks(x, z, REACH)) if (!this.bodies.has(t.key)) this.bodies.set(t.key, { body: this.make(t), x: t.x, z: t.z });
  }

  private make({ x, y, z, radius, height }: Trunk): RAPIER.RigidBody {
    const { world } = this.physics;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(this.physics.toLocalX(x), y + height / 2, this.physics.toLocalZ(z)));
    world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setDensity(0).setFriction(PHYSICS.scenery.treeFriction).setCollisionGroups(COLLIDES.barrier), body);
    return body;
  }

  dispose(): void {
    for (const t of this.bodies.values()) this.physics.removeAtNextStep(t.body);
    this.bodies.clear();
  }
}
