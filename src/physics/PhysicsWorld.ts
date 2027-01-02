/**
 * The Rapier physics world, stepped at a fixed rate.
 *
 * Rapier works with 32-bit numbers, so like the graphics it needs a zero point near the car. The
 * game may move its origin at any time, but the physics world only follows inside step(). The reason:
 * wheels feel for the ground with ray casts, and Rapier answers those from where things were at the
 * last step. Moving or removing the ground outside step() would leave the car hanging for one tick.
 *
 * So code that reads or places a Rapier body converts with toLocalX / toMapX from THIS class, which
 * are always right for the bodies, and not with FloatingOrigin's.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import type { FloatingOrigin } from '../core/origin';
import { answerWithSameObjects } from './sameObject';

const GROUND = 1;
const BARRIER = 2;
const VEHICLE = 4;
const LOOSE = 8;
const TRAFFIC = 16;
const BOXES = 32;
/** Rays of the wheels: what only they may meet touches nothing else. */
const FEELERS = 64;
const EVERYTHING = 0xffff;
const groups = (member: number, touches: number): number => ((member << 16) | touches) >>> 0;

/** Who can touch what. Wheels only feel for the ground, so they never climb a guardrail or a wall. */
export const COLLIDES = {
  ground: groups(GROUND, EVERYTHING),
  barrier: groups(BARRIER, EVERYTHING),
  vehicle: groups(VEHICLE, EVERYTHING),
  wheels: groups(VEHICLE | FEELERS, GROUND),
  /** The steel under a 4x4 is there twice: on the ground its own springs push (offroad/SkidPlates.ts), everything else it meets like the rest of the bodywork. */
  steel: groups(VEHICLE, GROUND),
  steelAbove: groups(VEHICLE, EVERYTHING & ~GROUND),
  /** The shape of a rock as the wheels feel it, to the last triangle. Bodywork meets a hull in the same place. */
  felt: groups(GROUND, FEELERS),
  /** A look along the ground: whatever stands up from it is in the way. */
  sight: groups(VEHICLE, BARRIER),
  /** Signs that have been knocked off fall on the ground, but cannot jam under a car: LoosePiece.ts pushes them out of its way. */
  loose: groups(LOOSE, GROUND | BARRIER),
  /** Traffic on its path only meets the player and wrecks. It drives above ground and past guardrails without touching them, and never blocks itself. */
  guided: groups(TRAFFIC, VEHICLE),
  /** Traffic off its path. What stands beside the road does not meet its shells, but plain boxes around them (TrafficBody.ts). */
  astray: groups(VEHICLE, EVERYTHING & ~BARRIER),
  boxes: groups(BOXES, BARRIER),
  /** The upper edge of a rail, which only those boxes feel (solidGround.ts). */
  railEdge: groups(BARRIER, BOXES),
  /** A wreck that has come to rest is held where it lies, so the ground has nothing to say. Traffic runs into it like the player. */
  resting: groups(VEHICLE, VEHICLE | TRAFFIC),
};

/** A rock that lies on the ground is a hull of its own, and the ground itself is a net: so one can tell what a wheel stands on. */
export const isStone = (collider: RAPIER.Collider): boolean => collider.shapeType() === RAPIER.ShapeType.ConvexPolyhedron;

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly dt = 1 / PHYSICS.world.ticksPerSecond;
  /** Map position of the physics engine's own zero point. */
  private zeroX: number;
  private zeroZ: number;
  private readonly leaving: RAPIER.RigidBody[] = [];

  private constructor(private readonly origin: FloatingOrigin) {
    this.zeroX = origin.x;
    this.zeroZ = origin.z;
    this.world = new RAPIER.World({ x: 0, y: -PHYSICS.world.gravity, z: 0 });
    this.world.timestep = this.dt;
    // Nothing is held up in the middle of a tick because it is about to touch something fixed. That protects from next to nothing here, but a loaded truck whose bumper has dipped to a centimetre above the
    // road would now and then stop dead (docs/notes/rapier.md)
    this.world.maxCcdSubsteps = 0;
    // After every step it goes through all bodies and shapes, to find those that the engine has made or removed on its own, and leaves 40 to 100 KB of garbage in a frame. Only soft bodies that tear do that,
    // and here are none
    this.world.mapNewSoftBodies = () => {};
  }

  static async create(origin: FloatingOrigin): Promise<PhysicsWorld> {
    await (loading ??= RAPIER.init().then(answerWithSameObjects));
    const p = new PhysicsWorld(origin);
    p.world.step(); // the very first step is slow; take it while the loading screen is up
    return p;
  }

  toLocalX(mapX: number): number { return mapX - this.zeroX; }
  toLocalZ(mapZ: number): number { return mapZ - this.zeroZ; }
  toMapX(localX: number): number { return localX + this.zeroX; }
  toMapZ(localZ: number): number { return localZ + this.zeroZ; }

  /** Advances one tick. New ground becomes solid for wheels after the step that follows its creation. */
  step(): void {
    this.followOrigin();
    for (const b of this.leaving) this.world.removeRigidBody(b);
    this.leaving.length = 0;
    this.world.step();
  }

  /** Removes a body at the next step, the same moment anything built to replace it becomes solid. */
  removeAtNextStep(body: RAPIER.RigidBody): void {
    this.leaving.push(body);
  }

  private followOrigin(): void {
    const dx = this.zeroX - this.origin.x;
    const dz = this.zeroZ - this.origin.z;
    if (dx === 0 && dz === 0) return;
    this.zeroX = this.origin.x;
    this.zeroZ = this.origin.z;
    this.world.forEachRigidBody((b) => {
      b.translation(scratch);
      scratch.x += dx;
      scratch.z += dz;
      b.setTranslation(scratch, false);
      if (b.isDynamic() && b.isEnabled()) {
        // Rapier remembers where bodies touched; without this it would push from the old place. What is switched off, like a trailer
        // that was left far behind, stays so: there is no ground under it.
        b.setEnabled(false);
        b.setEnabled(true);
      }
    });
  }

  dispose(): void {
    this.world.free();
  }
}

/** Rapier is loaded only once. Two calls of init() at the same time load it twice, and the world that was made first goes on in the memory of the other one. */
let loading: Promise<void> | undefined;

const scratch = { x: 0, y: 0, z: 0 };
