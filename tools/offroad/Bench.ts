/** A 4x4 on any solid ground, without the map or a browser. What it can do on an endless flat track is measured in tools/car. */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Group, Quaternion, Scene, Vector3 } from 'three';
import { PHYSICS } from '../../src/config/physics';
import { clamp } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import type { Ground, GroundSample } from '../../src/map/Ground';
import type { Surface } from '../../src/map/types';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Car, type CarKind } from '../../src/vehicles/Car';
import type { Drive, VehicleContext } from '../../src/vehicles/Vehicle';
import type { Height } from './shapes';

const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;

export interface Place {
  /** Makes the ground solid. */
  build(physics: PhysicsWorld): void;
  /** How high it is, and what it is made of. Without them: level, and rock. */
  height?: Height;
  surface?: Surface | ((x: number, z: number) => Surface);
}

/** Locks so many axles of a vehicle that stands, the rear one first, if they have lockers. */
export function lockAtOnce({ driveline, offroad, n }: Car, axles: number): void {
  const most = Math.min(axles, n.offroad!.lockers.axles);
  offroad!.lockers.wanted = most;
  Object.assign(driveline!.lock, { rear: most > 0, front: most > 1 });
}

export class Bench {
  /** Real pedals and a real steering wheel, so that nothing but the vehicle decides. */
  readonly input: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, steering: 'wheel', pedals: 'real', reverse: 'selector' };
  time = 0;
  said: string[] = [];
  private sum = 0;

  private constructor(readonly physics: PhysicsWorld, readonly car: Car, readonly origin: FloatingOrigin, private readonly height: Height) {}

  static async create(kind: CarKind, { build, height = () => 0, surface = 'rock' }: Place): Promise<Bench> {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    build(physics);
    const sample = (x: number, z: number): GroundSample => {
      const normal = new Vector3(height(x - 0.5, z) - height(x + 0.5, z), 1, (height(x, z - 1.2) - height(x, z + 1.2)) / 2.4).normalize();
      return { height: height(x, z), nx: normal.x, ny: normal.y, nz: normal.z, surface: typeof surface === 'function' ? surface(x, z) : surface, onRoad: false, bridge: false, s: null, d: null, water: 0 };
    };
    const said: string[] = [];
    const ctx: VehicleContext = { scene: new Scene(), origin, ground: { sample, height, creek: () => null } as unknown as Ground, models: null as never, say: (text) => said.push(text) };
    const car = new Car(physics, ctx, new Group(), kind);
    physics.step();
    const bench = new Bench(physics, car, origin, height);
    bench.said = said;
    return bench;
  }

  /** Puts it down with the middle between its axles at (x, z), facing +z or turned to the left by so much, and in this drive mode. */
  put(x: number, z: number, { turn = 0, speed = 0, drive = '4L' as Drive, lockers = 0, tires = 'road' as 'road' | 'trail' | 'sand' } = {}): this {
    const { car } = this;
    const middle = (car.n.wheelbase * (2 * car.n.weightOnFront - 1)) / 2; // the center of mass stands so far ahead of it
    const [cx, cz] = [x + middle * Math.sin(turn), z + middle * Math.cos(turn)];
    car.setUp(drive);
    car.offroad!.pressure.put(tires);
    car.place(cx, this.height(cx, cz), cz, Math.PI + turn, speed);
    this.lock(lockers);
    Object.assign(this.input, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    this.time = this.sum = 0;
    return this;
  }

  /** Locks so many axles at once, the rear one first, if they have lockers. */
  lock(axles: number): this {
    lockAtOnce(this.car, axles);
    return this;
  }

  tick(): void {
    const { car, physics } = this;
    car.tick(physics.dt, this.input);
    physics.step();
    car.afterStep();
    this.time += physics.dt;
  }

  /** Runs for so many seconds, or until `each` says true. Returns whether it did. */
  run(seconds: number, each?: () => unknown): boolean {
    for (const end = this.time + seconds - 1e-9; this.time < end;) {
      if (each?.() === true) return true;
      this.tick();
    }
    return false;
  }

  /** A driver who keeps a walking pace with the throttle and, if need be, the brake. */
  creep(speed: number): void {
    const off = speed - this.car.speed;
    this.sum = clamp(this.sum + off * 0.01, -0.3, 1);
    const wants = off * 0.6 + this.sum;
    this.input.throttle = clamp(wants, 0, 1);
    this.input.brake = clamp(-wants * 0.6 - 0.05, 0, 0.5);
  }

  get body(): RAPIER.RigidBody { return this.car.bodies[0]!.rigid; }
  get x(): number { return this.body.translation().x; }
  get y(): number { return this.body.translation().y; }
  get z(): number { return this.body.translation().z; }
  /** One of its own directions, as it points in the world. */
  axis(x: number, y: number, z: number): Vector3 { return new Vector3(x, y, z).applyQuaternion(new Quaternion().copy(this.body.rotation())); }
  /** Degrees: nose up, leaning to the right, and turned to the left. */
  get pitch(): number { return Math.asin(this.axis(0, 0, 1).y) * DEG; }
  get roll(): number { return Math.asin(this.axis(1, 0, 0).y) * DEG; }
  get heading(): number { const ahead = this.axis(0, 0, 1); return Math.atan2(ahead.x, ahead.z) * DEG; }

  /** Joules in all of it: height, speed and turning of the body, its springs and tires. Without an engine it can only get less. */
  get energy(): number {
    const { car: { n, chassis }, body } = this;
    const turning = new Vector3().copy(body.angvel() as Vector3);
    const around = [[n.inertia.pitch, this.axis(1, 0, 0)], [n.inertia.yaw, this.axis(0, 1, 0)], [n.inertia.roll, this.axis(0, 0, 1)]] as const;
    let sum = n.mass * (G * this.y + new Vector3().copy(body.linvel() as Vector3).lengthSq() / 2);
    for (const [inertia, axis] of around) sum += (inertia * turning.dot(axis) ** 2) / 2;
    for (const w of chassis.wheels) {
      const { mass, weight, travel, inertia, beam } = w.spec;
      // the stops of a beam axle sit closer together than its wheels
      const at = (w.lift + w.twin.lift) / 2 + ((w.lift - w.twin.lift) / 2) * (beam?.stops ?? 1);
      const [pressed, hangs] = [Math.max(0, at - travel.up), Math.min(0, at + travel.down)];
      const hard = Math.max(0, pressed - travel.rubber);
      sum += (travel.stop * (pressed ** 2 + hangs ** 2 + (travel.metal - 1) * hard ** 2)) / 2;
      sum += weight * w.lift + (w.spring * w.lift ** 2) / 2 + (w.stiff * Math.max(0, w.squash) ** 2) / 2 + (mass * w.climb ** 2) / 2 + (w.bar * (w.lift - w.twin.lift) ** 2) / 4 + (inertia * w.spin ** 2) / 2;
      if (w.envelope) sum += (w.spec.envelope!.rimSpring * w.envelope.bang ** 2 + w.spec.envelope!.sideSpring * Math.max(0, w.envelope.aside) ** 2) / 2;
    }
    return sum;
  }
}
