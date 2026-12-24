/** An endless flat (or sloping) test track for measuring the car without the map or a browser. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import type { Ground, GroundSample } from '../../src/map/Ground';
import type { Surface } from '../../src/map/types';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Sedan } from '../../src/vehicles/Sedan';

export interface TrackOptions {
  /** Rise per metre in the way the car faces, and to its left. */
  grade?: number;
  bank?: number;
  surface?: Surface | ((x: number, z: number) => Surface);
}

/** Metres. Only for driving on: when bodywork touches a slab as large as this, Rapier now and then pushes it the wrong way. */
const SIZE = 4000;

export class TestTrack {
  readonly input: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Seconds since the car was put down. */
  time = 0;

  private constructor(readonly physics: PhysicsWorld, readonly car: Sedan) {}

  static async create({ grade = 0, bank = 0, surface = 'asphalt' }: TrackOptions = {}): Promise<TestTrack> {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const normal = new THREE.Vector3(-bank, 1, -grade).normalize();
    const plane = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-normal.x, -normal.y, -normal.z)
      .setRotation(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal)));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(SIZE, 1, SIZE).setDensity(0).setFriction(PHYSICS.scenery.groundFriction).setCollisionGroups(COLLIDES.ground), plane);
    const sample = (x: number, z: number): GroundSample => ({
      height: bank * x + grade * z, nx: normal.x, ny: normal.y, nz: normal.z, surface: typeof surface === 'function' ? surface(x, z) : surface,
      onRoad: true, bridge: false, s: null, d: null,
    });
    const car = new Sedan(physics, { scene: new THREE.Scene(), origin, ground: { sample } as unknown as Ground, models: null as never }, new THREE.Group());
    physics.step();
    const track = new TestTrack(physics, car);
    track.put();
    return track;
  }

  /** Puts the car down facing up the slope (+z), rolling at `speed` m/s. */
  put(speed = 0, turn = 0): this {
    this.car.gearbox.manual = false;
    this.car.place(0, 0, 0, Math.PI + turn, speed);
    Object.assign(this.input, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    this.time = 0;
    return this;
  }

  tick(): void {
    const { car, physics } = this;
    car.tick(physics.dt, this.input);
    physics.step();
    car.afterStep();
    this.time += physics.dt;
  }

  /** Runs until `done` says so, or gives up after `most` seconds. Returns the seconds it took. */
  until(done: () => boolean, most = 60, each?: () => void): number {
    const start = this.time;
    while (this.time - start < most) {
      each?.();
      this.tick();
      if (done()) return this.time - start;
    }
    return Infinity;
  }

  run(seconds: number, each?: () => void): void {
    this.until(() => false, seconds, each);
  }

  get body(): RAPIER.RigidBody { return this.car.bodies[0]!.rigid; }
  get x(): number { return this.body.translation().x; }
  get y(): number { return this.body.translation().y; }
  get z(): number { return this.body.translation().z; }
  get mph(): number { return this.car.speed / 0.44704; }

  /** Lean to the right and nose-down angle against the horizon, radians, and turning speed to the left, rad/s. */
  get roll(): number { return Math.asin(axis(this.body, 1, 0, 0).y); }
  get dive(): number { return -Math.asin(axis(this.body, 0, 0, 1).y); }
  get yawRate(): number { return this.body.angvel().y; }
  get heading(): number { const f = axis(this.body, 0, 0, 1); return Math.atan2(f.x, f.z); }
}

const axis = (b: RAPIER.RigidBody, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyQuaternion(b.rotation() as THREE.Quaternion);
