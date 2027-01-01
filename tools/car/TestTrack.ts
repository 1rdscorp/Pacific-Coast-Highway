/** An endless flat (or sloping) test track for measuring the car and the truck without the map or a browser. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Wetness } from '../../src/conditions/Wetness';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import type { Ground, GroundSample } from '../../src/map/Ground';
import type { WaterHere } from '../../src/map/trail/Creeks';
import type { Surface } from '../../src/map/types';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Car, type CarKind } from '../../src/vehicles/Car';
import { SEDAN } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import type { LoadName } from '../../src/vehicles/truckSpec';
import type { VehicleContext, WinchAnchor } from '../../src/vehicles/Vehicle';

/** What a driver has under hands and feet: a real steering wheel and pedals, which most measurements need, or keys. */
export const REAL = { steering: 'wheel', pedals: 'real' } as const;
export const KEYS = { steering: 'keys', pedals: 'keys' } as const;

export interface TrackOptions {
  /** Which car. Without it the sedan. */
  kind?: CarKind;
  /** Rise per metre in the way the car faces, and to its left. */
  grade?: number;
  bank?: number;
  surface?: Surface | ((x: number, z: number) => Surface);
  /** How wet the road is, 0 to 1, and how deep water stands on it, millimetres: everywhere, or at a place. */
  wet?: number;
  water?: number | ((x: number, z: number) => number);
  /** Where the middle of the road is with its yellow line, metres to the left of where the car starts. Without it there is none. */
  line?: number;
  /** What a winch can hook on to. */
  anchors?: readonly WinchAnchor[];
  /** A creek that covers all of it. */
  creek?: WaterHere;
}

/** Metres. Only for driving on: when bodywork touches a slab as large as this, Rapier now and then pushes it the wrong way. */
const SIZE = 4000;
/** When the car gets this far from the middle of the slab, the slab is moved under it. Metres. */
const FAR = 2000;

export class TestTrack<V extends Car | Truck = Car> {
  readonly input: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Seconds since the car was put down. */
  time = 0;
  /** What the vehicle has told its driver. */
  said: string[] = [];

  private constructor(readonly physics: PhysicsWorld, readonly car: V, private readonly origin: FloatingOrigin, private readonly slab: RAPIER.RigidBody, private readonly options: TrackOptions) {}

  static create(options: TrackOptions = {}, model = new THREE.Group()): Promise<TestTrack> {
    return TestTrack.with(options, (physics, ctx) => new Car(physics, ctx, model, options.kind ?? SEDAN));
  }

  static truck(load: LoadName, options: TrackOptions = {}, models = { tractor: new THREE.Group(), trailer: new THREE.Group() }): Promise<TestTrack<Truck>> {
    return TestTrack.with(options, (physics, ctx) => new Truck(physics, ctx, load, models));
  }

  private static async with<V extends Car | Truck>(options: TrackOptions, make: (physics: PhysicsWorld, ctx: VehicleContext) => V): Promise<TestTrack<V>> {
    const { grade = 0, bank = 0, surface = 'asphalt', water = 0, line } = options;
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const normal = new THREE.Vector3(-bank, 1, -grade).normalize();
    const slab = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-normal.x, -normal.y, -normal.z)
      .setRotation(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal)));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(SIZE, 1, SIZE).setDensity(0).setFriction(PHYSICS.scenery.groundFriction).setCollisionGroups(COLLIDES.ground), slab);
    const height = (x: number, z: number): number => bank * x + grade * z;
    const sample = (x: number, z: number): GroundSample => ({
      height: height(x, z), nx: normal.x, ny: normal.y, nz: normal.z, surface: typeof surface === 'function' ? surface(x, z) : surface,
      onRoad: true, bridge: false, s: line === undefined ? null : z, d: line === undefined ? null : x - line, water: Math.max(0, (options.creek?.level ?? -Infinity) - height(x, z)),
    });
    const creek = (_x: number, _z: number, out: WaterHere): WaterHere | null => (options.creek ? Object.assign(out, options.creek) : null);
    const said: string[] = [];
    /** `options` may be changed while the test runs: it can begin to rain. */
    const wetness: Wetness = { get wet() { return options.wet ?? 0; }, depth: (at, x, z) => (at.water > 0 ? 1000 * at.water : typeof water === 'function' ? water(x, z) : water) };
    const car = make(physics, {
      scene: new THREE.Scene(), origin, ground: { sample, height, creek } as unknown as Ground, models: null as never, wetness, anchors: () => options.anchors ?? [], say: (text) => said.push(text),
    });
    physics.step();
    const track = new TestTrack(physics, car, origin, slab, options);
    track.said = said;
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
    this.carryOn();
  }

  /** Far from zero the physics engine gets imprecise, and the slab comes to an end. So both follow the car. */
  private carryOn(): void {
    const { physics, slab } = this;
    const [x, z] = [this.x, this.z];
    const at = slab.translation();
    if (Math.hypot(x - physics.toMapX(at.x), z - physics.toMapZ(at.z)) < FAR) return;
    this.origin.focus(x, z);
    const { grade = 0, bank = 0 } = this.options;
    const normal = new THREE.Vector3(-bank, 1, -grade).normalize();
    slab.setTranslation({ x: physics.toLocalX(x) - normal.x, y: bank * x + grade * z - normal.y, z: physics.toLocalZ(z) - normal.z }, false);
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
  get x(): number { return this.physics.toMapX(this.body.translation().x); }
  get y(): number { return this.body.translation().y; }
  get z(): number { return this.physics.toMapZ(this.body.translation().z); }
  get mph(): number { return this.car.speed / 0.44704; }

  /** Lean to the right and nose-down angle against the horizon, radians, and turning speed to the left, rad/s. */
  get roll(): number { return Math.asin(axis(this.body, 1, 0, 0).y); }
  get dive(): number { return -Math.asin(axis(this.body, 0, 0, 1).y); }
  get yawRate(): number { return this.body.angvel().y; }
  get heading(): number { const f = axis(this.body, 0, 0, 1); return Math.atan2(f.x, f.z); }
}

const axis = (b: RAPIER.RigidBody, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyQuaternion(b.rotation() as THREE.Quaternion);
