/**
 * Makes the rock faces around the vehicle solid where they are drawn. Behind them lies the smooth ground of the map, which StaticColliders.ts makes solid. The pieces come
 * from a worker while you drive, so this keeps asking.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import type { FloatingOrigin } from '../core/origin';
import type { VehicleBody } from '../vehicles/Vehicle';
import { distanceTo, type SolidPiece } from '../world/rocks/pieces';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

/** What world/rocks/Crags.ts knows. */
export interface RockFaces {
  /** Pieces within `reach` metres of a place on the map. Where nobody has asked before, they come a moment later. */
  near(at: THREE.Vector3, reach: number): Iterable<SolidPiece>;
}

/** Rock is solid within this distance of the middle of each body of the vehicle, and let go of beyond the second one, metres. */
const REACH = 16;
const KEEP = 26;
/** Looks again after this many metres or updates. */
const STEP = 3;
const PATIENCE = 20;
/** Triangles made solid in one update, nearest first, and one piece at least: a thousand of them take one to two milliseconds. */
const AT_ONCE = 400;

export class CragColliders {
  private readonly bodies = new Map<string, { body: RAPIER.RigidBody; piece: SolidPiece }>();
  private waiting: SolidPiece[] = [];
  /** Where the bodies of the vehicle are, and where they were at the last look, on the map. */
  private places: THREE.Vector3[] = [];
  private looked: THREE.Vector3[] = [];
  private updates = 0;

  constructor(private readonly physics: PhysicsWorld, private readonly origin: FloatingOrigin, private readonly faces: RockFaces) {}

  /** Call regularly with the car, or the tractor and its trailer. */
  update(vehicle: readonly Pick<VehicleBody, 'object'>[]): void {
    this.places.length = vehicle.length;
    vehicle.forEach(({ object: { position } }, k) => {
      (this.places[k] ??= new THREE.Vector3()).set(this.origin.toMapX(position.x), position.y, this.origin.toMapZ(position.z));
    });
    const moved = this.places.some((p, k) => !this.looked[k] || p.distanceTo(this.looked[k]) > STEP);
    if (moved || ++this.updates > PATIENCE) this.look();
    for (let made = 0; this.waiting.length;) {
      const piece = this.waiting.at(-1)!;
      made += piece.index.length / 3;
      if (made > AT_ONCE && made > piece.index.length / 3) break;
      this.bodies.set(piece.key, { body: this.make(piece), piece });
      this.waiting.pop();
    }
  }

  private look(): void {
    this.updates = 0;
    this.looked = this.places.map((p) => p.clone());
    const away = (piece: SolidPiece) => Math.min(...this.places.map((p) => distanceTo(piece, p)));
    for (const [key, { body, piece }] of this.bodies) {
      if (away(piece) < KEEP) continue;
      this.physics.removeAtNextStep(body);
      this.bodies.delete(key);
    }
    const found = new Map<string, SolidPiece>();
    for (const p of this.places) for (const piece of this.faces.near(p, REACH)) if (!this.bodies.has(piece.key)) found.set(piece.key, piece);
    this.waiting = [...found.values()].map((piece) => ({ piece, far: away(piece) })).sort((a, b) => b.far - a.far).map(({ piece }) => piece);
  }

  private make({ x, y, z, place, index }: SolidPiece): RAPIER.RigidBody {
    const { world } = this.physics;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(this.physics.toLocalX(x), y, this.physics.toLocalZ(z)));
    const shape = RAPIER.ColliderDesc.trimesh(place, index, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
    world.createCollider(shape.setDensity(0).setFriction(PHYSICS.scenery.groundFriction).setCollisionGroups(COLLIDES.ground), body);
    return body;
  }

  dispose(): void {
    for (const { body } of this.bodies.values()) this.physics.removeAtNextStep(body);
    this.bodies.clear();
  }
}
