/**
 * The traffic close to the player, where it is solid. On its path a vehicle is led by its driver (src/traffic). A blow takes it away from him, and the physics engine moves it. After a light brush the
 * driver goes on; otherwise it stays where it comes to rest, as a wreck with its hazard lights on, until nobody sees it go.
 *
 * Also tells the drivers what is in their way, and knows what the player has hit: `crashes`.
 */
import { Quaternion, Vector3 } from 'three';
import type { Wetness } from '../conditions/Wetness';
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';
import type { Ground } from '../map/Ground';
import type { RoadPath } from '../map/RoadPath';
import { Crashes } from '../physics/Crashes';
import { obstacle, type Obstacle, type Outline } from '../physics/obstacle';
import { OtherBlows } from '../physics/OtherBlows';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { SolidTraffic } from '../physics/SolidTraffic';
import type { SolidVehicle } from '../physics/SolidVehicle';
import type { Driven, Traffic } from '../traffic/Traffic';
import type { Vehicle } from '../vehicles/Vehicle';
import { lookOffPath } from './offPath';

const { solid: SOLID, goesOn: GOES_ON, steers: STEERS, driver: { stunned: STUNNED } } = PHYSICS.traffic;
const LANE = PHYSICS.autopilot.laneCenter;
/** No more than this many become solid in one frame. */
const AT_ONCE = 3;
/** Further away than this from the player nothing can slide about any more, metres: the ground there goes away. */
const FROZEN = 230;
/** Deeper in the sea than this nobody sees it, metres. */
const SUNK = -4;
/** Whether a wreck may go is looked at so often, seconds. */
const LOOKS = 0.5;
/** Slower than this somebody stands, m/s. */
const STANDS = 0.5;
/** Whoever drives on stands as straight in the lane as this, as the cosine. */
const STRAIGHT = 0.9;
/** Slower than this nobody steers any more, m/s, nor so far beside the road, metres. */
const CRAWLS = 1;
const BESIDE = 1;

/** A vehicle that is solid, or was hit and lies there. */
interface Near {
  readonly solid: SolidVehicle;
  /** The one at whose wheel somebody sits, and its trailer if it has one. */
  readonly parts: readonly Driven[];
  /** What its driver shrugs off compared with that of an ordinary car, as a change of speed: 1 or less. */
  readonly feels: number;
  /** A blow has taken it off its path. */
  lost: boolean;
  /** It stood when that happened. */
  stood: boolean;
  /** Seconds since then, and since it has come to rest; and where it is in the way of others. */
  seconds: number;
  rests: number;
  readonly blocks: readonly Obstacle[];
}

/** What this needs of the traffic. */
export type Drivers = Pick<Traffic, 'vehicles' | 'things' | 'aim' | 'lose' | 'resume' | 'remove' | 'unseen'>;

const nothing = (): Obstacle => ({ from: 0, to: 0, left: 0, right: 0, along: 0, across: 0 });

export class NearTraffic {
  readonly crashes: Crashes;
  /** What they have hit without the player. */
  readonly others: OtherBlows;
  private readonly solid: SolidTraffic;
  /** By the one at whose wheel somebody sits. */
  private readonly near = new Map<Driven, Near>();
  private readonly blocks = [nothing(), nothing()];
  private looks = 0;
  /** Where the player is, MAP coordinates. */
  private x = 0;
  private z = 0;

  constructor(
    private readonly physics: PhysicsWorld, private readonly road: RoadPath, ground: Pick<Ground, 'sample'>, wetness: Wetness, private readonly traffic: Drivers,
  ) {
    this.crashes = new Crashes(physics);
    this.others = new OtherBlows(physics);
    this.solid = new SolidTraffic(physics, ground, wetness);
    this.solid.prepare();
  }

  /** The player is put down somewhere else: that is no crash. Until he stands there nobody works out where the bodies go, so all of them are switched off. */
  jump(): void {
    this.crashes.jump();
    this.others.clear();
    for (const { parts, solid, lost } of this.near.values()) {
      if (lost) solid.switchOff();
      else this.letGo(parts[0]!, solid);
    }
  }

  private letGo(v: Driven, solid: SolidVehicle): void {
    this.near.delete(v);
    this.solid.giveBack(solid);
  }

  /** The player is put down at a place: whoever is this near to it goes, and wrecks also when they are no further away than `wrecks`. MAP coordinates, metres. */
  makeRoom(x: number, z: number, metres: number, wrecks = 0): void {
    const { vehicles } = this.traffic;
    for (let k = vehicles.length - 1; k >= 0; k--) {
      const v = vehicles[k]; // a vehicle takes its trailer along, so there may be fewer than a moment ago
      if (v && Math.hypot(v.position.x - x, v.position.z - z) < Math.max(metres, v.held === 'physics' ? wrecks : 0)) this.traffic.remove(v);
    }
  }

  /** Once per frame, before the ticks: who is solid, who drives on, who goes, and what is in the way of traffic. */
  look(dt: number, vehicle: Vehicle): void {
    this.looks -= dt;
    const looks = this.looks <= 0;
    if (looks) this.looks = LOOKS;
    const { x, z } = vehicle.bodies[0]!.rigid.translation(spot);
    this.x = this.physics.toMapX(x);
    this.z = this.physics.toMapZ(z);
    for (const one of this.near.values()) {
      const { solid, lost } = one;
      const v = one.parts[0]!;
      const gone = !this.traffic.vehicles.includes(v);
      if (gone || (lost ? looks && this.mayGo(one) : this.away(v) > SOLID.until)) {
        if (!gone && lost) this.traffic.remove(v);
        this.letGo(v, solid);
      } else if (lost) this.keep(one, dt, this.away(v));
    }
    let free = AT_ONCE;
    for (const v of this.traffic.vehicles) {
      if (!free) break;
      if (v.pulledBy || v.held !== 'driver' || this.near.has(v) || !(this.away(v) < SOLID.from)) continue; // without a place nobody is near
      this.take(v);
      free--;
    }
    this.block(vehicle);
  }

  /** How far away from the player, metres. */
  private away({ position }: Driven): number {
    return Math.hypot(position.x - this.x, position.z - this.z);
  }

  /** It comes close: from here on one can run into it. */
  private take(v: Driven): void {
    const trailer = this.traffic.vehicles.find((t) => t.pulledBy === v);
    const parts = trailer ? [v, trailer] : [v];
    const solid = this.solid.take(v.model, trailer?.model ?? null);
    const mass = parts.reduce((sum, { model }) => sum + PHYSICS.traffic.vehicles[model].mass, 0);
    const one: Near = { solid, parts, feels: Math.min(1, Math.sqrt(GOES_ON.heavy / mass)), lost: false, stood: false, seconds: 0, rests: 0, blocks: parts.map(nothing) };
    parts.forEach((part, k) => {
      this.traffic.aim(part, at, turn);
      solid.place(k, at, turn);
    });
    solid.onLoose = () => {
      if (!one.lost) {
        one.seconds = 0;
        one.stood = v.speed < STANDS;
      }
      one.lost = true;
      one.rests = 0;
      for (const part of parts) this.traffic.lose(part);
    };
    this.near.set(v, one);
  }

  /** Looks after one that is off its path. */
  private keep(one: Near, dt: number, away: number): void {
    const { solid } = one;
    one.seconds += dt;
    if (solid.off) {
      if (away < SOLID.from) solid.lie();
      return;
    }
    if (away > (solid.resting ? SOLID.until : FROZEN)) {
      solid.switchOff();
      return;
    }
    one.rests = solid.resting ? one.rests + dt : 0;
    if (!solid.resting && one.seconds > STUNNED) this.steer(one);
    if (solid.damage > GOES_ON.damage * one.feels || !solid.drivable) return;
    if (one.rests > GOES_ON.standing || (!one.stood && !solid.resting && one.seconds > GOES_ON.rolling)) this.goOn(one);
  }

  /** While it rolls on and its driver brakes, he keeps it on the road as well as he can: he steers for a point of his lane further on. */
  private steer({ solid: { bodies: [body] }, parts: [v] }: Near): void {
    if (!body || !v) return;
    body.steer = 0;
    if (!v.occupied || !body.onWheels) return;
    const { s, d } = this.road.nearest(body.at.x, body.at.z);
    ahead.set(0, 0, 1).applyQuaternion(body.turn);
    const speed = body.velocity.dot(ahead);
    if (speed < CRAWLS || Math.abs(d) > this.road.edge(s, d) + BESIDE) return;
    const { x, y, z } = this.road.offset(s + v.way * Math.max(STEERS.atLeast, STEERS.seconds * speed), v.way * LANE, spot);
    at.set(x, y, z).sub(body.at).applyQuaternion(turn.copy(body.turn).invert());
    const { axles } = v.kind;
    const lock = (STEERS.lock * Math.PI) / 180;
    body.steer = clamp(Math.atan2(2 * (axles[0]! - axles.at(-1)!) * at.x, at.x * at.x + at.z * at.z), -lock, lock);
  }

  /** Its driver takes over again, if it stands in a lane and looks along it. After more than a brush he will soon stop somewhere to see what has happened. */
  private goOn(one: Near): void {
    const { solid, parts, feels } = one;
    const [v] = parts as [Driven];
    const { s, d } = this.road.nearest(v.position.x, v.position.z);
    const { tx, tz } = this.road.at(s);
    ahead.set(0, 0, 1).applyQuaternion(v.quaternion);
    if ((ahead.x * tx + ahead.z * tz) * v.way < STRAIGHT || Math.abs(d) > this.road.edge(s, d)) return;
    if (!this.traffic.resume(v, s, d, Math.max(0, solid.bodies[0]!.velocity.dot(ahead)), solid.damage > GOES_ON.shrugs * feels)) return;
    one.lost = false;
    parts.forEach((part, k) => {
      this.traffic.aim(part, at, turn);
      solid.regain(k, at, turn);
      part.signal = 'off';
      part.flash = part.brake = false;
    });
  }

  /** A wreck goes when nobody can see that. */
  private mayGo({ parts }: Near): boolean {
    return parts.every(({ position }) => !Number.isFinite(position.y) || position.y < SUNK || this.traffic.unseen(position));
  }

  /** What is in the way of traffic: the player with his trailer, and wrecks. Bodies that are switched off, like a trailer that the player has left far behind, still stand where they are. */
  private block(vehicle: Vehicle): void {
    this.traffic.things.length = 0;
    const { bodies, joined } = vehicle;
    for (let k = 0; k < bodies.length; k++) {
      this.blocks[k]!.own = k < joined.length;
      this.add(bodies[k]!, this.blocks[k]!);
    }
    for (const { lost, solid: { outlines }, blocks } of this.near.values()) if (lost) for (let k = 0; k < outlines.length; k++) this.add(outlines[k]!, blocks[k]!);
  }

  private add(outline: Outline, out: Obstacle): void {
    if (obstacle(outline, this.road, this.physics, out)) this.traffic.things.push(out);
  }

  /** In every tick, before the player's vehicle works out its own. */
  before(vehicle: Vehicle): void {
    this.solid.before(vehicle);
  }

  /** After the traffic has moved on, and just before the physics engine does. */
  tick(vehicle: Vehicle, dt: number): void {
    for (const { solid, parts, lost } of this.near.values()) {
      if (lost) continue;
      for (let k = 0; k < parts.length; k++) {
        this.traffic.aim(parts[k]!, at, turn);
        solid.bodies[k]!.guide(at, turn);
      }
    }
    this.solid.tick(dt);
    this.crashes.beforeStep(vehicle);
  }

  /** After the physics engine and `afterStep` of the player's vehicle. */
  afterStep(vehicle: Vehicle, dt: number): void {
    this.solid.afterStep(dt);
    this.crashes.afterStep(vehicle, dt);
    this.others.afterStep(this.solid.vehicles, vehicle.joined, dt);
  }

  /** Once per frame, after `present` of the traffic: puts those that are off their path `alpha` of the way between the last two ticks. */
  present(alpha: number, dt: number): void {
    for (const { solid, parts, lost, seconds } of this.near.values()) {
      if (!lost) continue;
      for (let k = 0; k < parts.length; k++) {
        const v = parts[k]!;
        if (!solid.off) solid.show(k, alpha, v.position, v.quaternion);
        lookOffPath(v, solid.bodies[k]!, seconds, dt);
      }
    }
  }
}

const at = new Vector3();
const turn = new Quaternion();
const ahead = new Vector3();
const spot = { x: 0, y: 0, z: 0 };
