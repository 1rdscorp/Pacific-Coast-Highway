/** Traffic for tests of crashes: everybody drives along a line beside the centreline at a steady speed, whatever is in the way. And the player among them, on the real road, as in Game.simulate(). */
import { Quaternion, Vector3 } from 'three';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { NearTraffic, type Drivers } from '../../src/game/NearTraffic';
import type { DriveInput } from '../../src/input/Input';
import type { Place } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Crash } from '../../src/physics/Crashes';
import type { Obstacle } from '../../src/physics/obstacle';
import type { OtherBlow } from '../../src/physics/OtherBlows';
import { DRY, type Wetness } from '../../src/conditions/Wetness';
import type { SolidVehicle } from '../../src/physics/SolidVehicle';
import type { TrafficBody } from '../../src/physics/TrafficBody';
import type { Driven } from '../../src/traffic/Traffic';
import { poseOnRoad } from '../../src/traffic/poseOnRoad';
import { unseen } from '../../src/traffic/unseen';
import { idle, MPH, type Rig } from './physicsRig';

export class SteadyTraffic implements Drivers {
  readonly vehicles: Driven[] = [];
  readonly things: Obstacle[] = [];
  /** Where the camera is. */
  readonly eye: Place = { x: 0, y: 0, z: 0 };
  /** What `resume` answers. */
  goesOn = true;
  private numbers = 0;

  constructor(private readonly road: RoadPath) {}

  /** `mph` below 0 drives against the route. */
  add(model: TrafficModelId, s: number, d: number, mph: number, pulledBy: Driven | null = null): Driven {
    const v: Driven = {
      id: ++this.numbers, model, kind: TRAFFIC_MODELS[model], radius: TRAFFIC_MODELS[model].wheel.radius, paint: 0, plate: 0, pulledBy, occupied: true, position: new Vector3(), quaternion: new Quaternion(), velocity: new Vector3(), speed: Math.abs(mph) * MPH,
      spin: 0, steer: 0, roll: 0, pitch: 0, twist: 0, brake: false, reverse: false, signal: 'off', flash: false, lights: 'day', horn: false, rpm: pulledBy ? 0 : 1800, load: 0.25, presence: 1,
      s, d, way: mph < 0 ? -1 : 1, held: 'driver',
    };
    this.vehicles.push(v);
    this.aim(v, v.position, v.quaternion);
    return v;
  }

  tick(dt: number): void {
    for (const v of this.vehicles) if (v.held === 'driver') v.s += v.way * v.speed * dt;
  }

  present(): void {
    for (const v of this.vehicles) if (v.held === 'driver') this.aim(v, v.position, v.quaternion);
  }

  aim(v: Driven, at: Vector3, turn: Quaternion): void { poseOnRoad(this.road, v.model, v.s, v.d, v.way, at, turn); }
  lose(v: Driven): void { v.held = 'physics'; }
  unseen(at: Place): boolean { return unseen(at, { eye: this.eye, dark: false }, null); }
  resume(v: Driven, s: number, d: number, speed: number): boolean {
    if (this.goesOn) Object.assign(v, { s, d, speed, held: 'driver' });
    return this.goesOn;
  }
  remove(v: Driven): void {
    const first = v.pulledBy ?? v;
    for (let k = this.vehicles.length - 1; k >= 0; k--) if (this.vehicles[k] === first || this.vehicles[k]!.pulledBy === first) this.vehicles.splice(k, 1);
  }
}

/** What moves the traffic in such a test: `SteadyTraffic`, or real drivers. */
export interface Movers extends Drivers {
  look?(dt: number): void;
  tick(dt: number): void;
  present(alpha: number): void;
}

/** Everything that has to do with one another when two vehicles meet. */
export class Meeting<T extends Movers = SteadyTraffic> {
  readonly near: NearTraffic;
  readonly blows: Crash[] = [];
  /** Those of the others, without the player. */
  readonly others: OtherBlow[] = [];
  /** The camera goes where the player goes. */
  follows = true;
  /** The hardest scraping of all frames. */
  scraped = { force: 0, speed: 0 };

  constructor(readonly rig: Rig, readonly traffic: T, wetness: Wetness = DRY) {
    this.near = new NearTraffic(rig.physics, rig.road, rig.ctx.ground, wetness, this.traffic);
  }

  /** The player stands or drives there, and nobody else is about. */
  begin(s: number, d: number, turn = 0, mph = 0): this {
    this.traffic.vehicles.length = this.blows.length = this.others.length = 0;
    this.scraped = { force: 0, speed: 0 };
    this.follows = true;
    this.rig.put(s, d, turn, mph * MPH);
    this.near.jump();
    this.near.look(0, this.rig.car);
    return this;
  }

  /** The solid body of a vehicle, or null while it has none. */
  body(v: Driven, trailer = false): TrafficBody | null {
    const { near } = this.near as unknown as { near: Map<Driven, { solid: SolidVehicle }> };
    return near.get(v)?.solid.bodies[trailer ? 1 : 0] ?? null;
  }

  frame(input: DriveInput, dt = 1 / 60): void {
    const { rig: { car, physics, colliders, origin }, rig, near, traffic } = this;
    colliders.update(rig.x, rig.z);
    if (this.follows && traffic instanceof SteadyTraffic) Object.assign(traffic.eye, { x: rig.x, y: rig.y + 2, z: rig.z });
    near.look(dt, car);
    traffic.look?.(dt);
    const ticks = Math.round(dt / physics.dt);
    for (let k = 0; k < ticks; k++) {
      near.before(car);
      car.tick(physics.dt, input);
      traffic.tick(physics.dt);
      near.tick(car, physics.dt);
      physics.step();
      car.afterStep();
      near.afterStep(car, physics.dt);
    }
    car.present(1, dt);
    traffic.present(1);
    near.present(1, dt);
    if (origin.focus(rig.x, rig.z)) car.present(1, 0);
    const { blows, scraping } = near.crashes;
    this.blows.push(...blows);
    this.others.push(...near.others.blows);
    if (scraping.force > this.scraped.force) this.scraped = { ...scraping };
    near.crashes.clear();
    near.others.clear();
  }

  run(seconds: number, input: DriveInput = idle(), each?: () => void): this {
    for (let k = 0; k < seconds * 60; k++) { this.frame(input); each?.(); }
    return this;
  }
}
