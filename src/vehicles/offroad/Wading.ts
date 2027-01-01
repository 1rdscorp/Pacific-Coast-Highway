/** What the water of a creek does to a vehicle that drives through it: it pushes against the body, lifts it a little, and wets the brakes. */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { CarNumbers } from '../carSpec';
import type { Chassis } from '../parts/Chassis';
import type { VehicleContext } from '../Vehicle';

export class Wading {
  /** Metres of water at the deepest wheel. */
  depth = 0;
  /** What is left of the force of the brakes, 0 to 1. */
  brakes = 1;

  constructor(readonly physics: PhysicsWorld, readonly body: RAPIER.RigidBody, readonly ctx: VehicleContext, readonly n: CarNumbers, readonly chassis: Chassis) {}

  dry(): void {
    this.depth = 0;
    this.brakes = 1;
  }

  /** Once per tick, before the physics engine takes its step. */
  tick(_dt: number): void {}
}
