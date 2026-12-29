/**
 * Signs and marker posts that give way when a vehicle hits them.
 *
 * Nothing here is solid for the physics engine while it stands, because a fixed post would stop a car dead for one tick. The few
 * signs near the vehicle are compared with the shape of its bodywork after every tick instead. One that is hit comes off and
 * becomes a LoosePiece; the vehicle pays for that with a push at the point of contact. One that is only leant on slowly leans
 * over first. Marker posts are plastic: they lie down under the car and swing back up.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, lerp, smoothstep } from '../core/math';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import type { World } from '../world/World';
import { Bodywork } from './Bodywork';
import { pointsOn, slabsOf, type Breakable } from './Breakable';
import { Leaning } from './Leaning';
import { LoosePiece } from './LoosePiece';
import type { PhysicsWorld } from './PhysicsWorld';

/** Things this close to the vehicle are watched, metres. The list is made again after it has moved by `STEP`. */
const REACH = 45;
const STEP = 8;
/** A tick is looked at in strides of this length, so that no corner of the bodywork passes a post unnoticed. Metres. */
const STRIDE = 0.1;
/** Moving further than this in one tick means that the vehicle has been put somewhere else, metres. */
const JUMP = 3;
/** A bumper pushes no lower than this, metres. */
const BUMPER = 0.45;
/** Beyond this distance from the vehicle a piece at rest becomes a picture, and beyond the second any piece, because the ground there goes away. Metres. */
const FREEZE = { resting: 250, any: 340 };
/** A piece further away than it can be seen, and this much more, stands up again. Metres. */
const UNSEEN = 100;
/** Under a low floor a marker post lies at this share of its height, and between these shares of the post's own length a floor is high. */
const LIES_AT = 0.5;
const HIGH_FLOOR = [0.35, 0.95] as const;
/** At this speed the blow against a sign or a post is as loud as it gets, m/s. */
const LOUD = 20;

/** What is known about one sign or post. */
interface Item {
  thing: Breakable;
  /** Places on it that can be hit, map coordinates, and the distance from its foot to the furthest. */
  points: THREE.Vector3[];
  radius: number;
  lean: Leaning | null;
  /** How far a vehicle has bent it in this tick, radians. */
  bent: number;
  piece: LoosePiece | null;
}

export class Breakaway {
  private bodies: readonly VehicleBody[] = [];
  /** What the vehicle tells of itself for the sound. */
  private noises: Vehicle['noises'] = [];
  private vehicles: Bodywork[] = [];
  private readonly items = new Map<Breakable, Item>();
  /** Still standing, and close to the vehicle. */
  private near: Item[] = [];
  private leaning: Item[] = [];
  private loose: Item[] = [];
  private lookedX = Infinity;
  private lookedZ = Infinity;
  private known = 0;

  constructor(private readonly physics: PhysicsWorld, private readonly world: Pick<World, 'ctx' | 'breakables'>) {}

  /** After every physics step: looks whether the vehicle has run into anything. */
  tick(vehicle: Vehicle): void {
    const { dt } = this.physics;
    const { bodies } = vehicle;
    this.noises = vehicle.noises;
    if (bodies !== this.bodies || bodies.length !== this.vehicles.length) { // a trailer may be uncoupled
      this.bodies = bodies;
      this.vehicles = bodies.map((b) => new Bodywork(b));
    }
    for (const v of this.vehicles) v.follow(this.physics);
    const { x, z } = this.vehicles[0]!.middle;
    if (Math.hypot(x - this.lookedX, z - this.lookedZ) > STEP || this.known !== this.world.breakables.length) this.look(x, z);
    // pieces first: one that breaks off in this tick is moved along by snap()
    for (const i of this.loose) i.piece!.tick(this.vehicles, dt);
    if (this.near.length) for (const v of this.vehicles) this.feel(v);
    if (this.leaning.length) this.bend(dt);
  }

  /** Lists what stands around the vehicle, and lets go of what is far behind. */
  private look(x: number, z: number): void {
    this.lookedX = x;
    this.lookedZ = z;
    this.known = this.world.breakables.length;
    this.near = [];
    for (const thing of this.world.breakables) {
      const distance = Math.hypot(thing.x - x, thing.z - z);
      if (distance > REACH) continue;
      let item = this.items.get(thing);
      if (!item) this.items.set(thing, (item = watch(thing)));
      if (!item.piece) this.near.push(item);
    }
    for (const item of this.loose) {
      const { at } = item.piece!;
      const distance = Math.hypot(at.x - x, at.z - z);
      if (distance > item.thing.visible + UNSEEN) this.reset(item);
      else if (distance > (item.piece!.resting ? FREEZE.resting : FREEZE.any)) item.piece!.freeze();
    }
    this.loose = this.loose.filter((i) => i.piece);
  }

  /** Follows a vehicle through the last tick and deals with everything it touches. */
  private feel(vehicle: Bodywork): void {
    const { middle, radius, moved } = vehicle;
    const strides = moved > JUMP ? 1 : Math.max(1, Math.ceil(moved / STRIDE));
    for (const item of this.near) {
      if (item.piece || Math.hypot(item.thing.x - middle.x, item.thing.z - middle.z) > radius + item.radius + moved) continue;
      for (let k = 1; k <= strides; k++) {
        vehicle.lookBack(k / strides);
        if (!deepest(item, vehicle)) continue;
        this.hit(item, vehicle, 1 - k / strides);
        break;
      }
    }
    vehicle.lookBack(1);
  }

  /** `contact` says where the vehicle has reached the thing. `rest` is the part of the tick that was still to come. */
  private hit(item: Item, vehicle: Bodywork, rest: number): void {
    const { thing } = item;
    const { point, away, depth } = contact;
    const { snapSpeed, give } = PHYSICS.scenery.breakaway;
    vehicle.velocityAt(point.x, point.y, point.z, velocity);
    // so deep at once: a car in the air has come down on it, or clips it with its belly
    if (!item.lean && depth > 2 * STRIDE) away.copy(velocity);
    away.setY(0);
    if (away.lengthSq() < 1e-6) away.copy(velocity).setY(0); // it only touches from above
    away.normalize();
    const closing = velocity.dot(away);
    if (thing.kind === 'cone' || (thing.kind !== 'marker' && (closing > snapSpeed || depth > give))) {
      this.snap(item, vehicle, closing, rest);
      return;
    }
    if (!item.lean) {
      item.lean = new Leaning(thing);
      this.leaning.push(item);
      if (thing.kind === 'marker') this.noises.push({ what: 'post', strength: clamp(closing / LOUD, 0, 1) });
    }
    if (thing.kind === 'marker') {
      if (!item.lean.held) item.lean.aim(away.x, away.z);
      return; // bend() sees to the rest
    }
    item.lean.aim(away.x, away.z);
    item.bent = Math.max(item.bent, Math.atan2(depth, Math.max(point.y - thing.y, BUMPER)));
    // it holds back the vehicle, but never pushes it away
    const { hold } = PHYSICS.scenery.breakaway[thing.kind];
    const push = Math.min(hold * this.physics.dt, vehicle.mass * Math.max(0, closing));
    if (push > 0) vehicle.strike(away.multiplyScalar(-push), point.x, point.y, point.z, this.physics);
  }

  /** Breaks the thing off its stumps. */
  private snap(item: Item, vehicle: Bodywork, closing: number, rest: number): void {
    const { thing, lean } = item;
    const { point, away } = contact;
    if (thing.kind === 'marker') return;
    const cone = thing.kind === 'cone';
    thing.struck?.();
    this.noises.push({ what: cone ? 'post' : 'sign', strength: clamp(closing / LOUD, 0, 1) });
    const { ground } = this.world.ctx;
    const { stump } = PHYSICS.scenery.breakaway;
    const [cos, sin] = [Math.cos(thing.yaw), Math.sin(thing.yaw)];
    const heights = thing.posts.map((p, k) => {
      if (cone) return 0; // it leaves nothing behind
      const [x, z] = [thing.x + p.x * cos + p.z * sin, thing.z - p.x * sin + p.z * cos];
      const uneven = Math.abs(Math.sin(thing.x * 7.3 + thing.z * 3.1 + k * 2.4)); // no two break at the same height
      return clamp(ground.height(x, z, thing.y + 1) - thing.y, -0.6, 0.6) + stump.least + stump.more * uneven;
    });
    thing.cut(heights);
    tilt.identity();
    if (lean) lean.tilt(tilt);
    // by the end of the tick the vehicle has carried it along
    vehicle.lookBack(1);
    point.add(velocity.setY(0).multiplyScalar(rest * this.physics.dt));
    const piece = (item.piece = new LoosePiece(this.physics, ground, thing, heights, tilt, velocity));
    if (lean) {
      const rate = clamp(lean.rate, 0, PHYSICS.scenery.breakaway.fall);
      lean.axis(spin).multiplyScalar(rate);
      velocity.copy(piece.at).sub(foot.set(thing.x, thing.y, thing.z));
      piece.launch(velocity.crossVectors(spin, velocity), spin);
    }
    piece.shove(this.vehicles, this.physics.dt);
    this.loose.push(item);
    this.leaning = this.leaning.filter((i) => i !== item);
    item.lean = null;
    item.bent = 0;

    // the vehicle does the work of snapping the posts and brings the sign up to its own speed
    if (closing <= 0) return;
    const { mass } = vehicle;
    const work = lean ? 0 : PHYSICS.scenery.breakaway[thing.kind].snap * thing.posts.length;
    const left = Math.sqrt(Math.max(closing ** 2 - (2 * work) / mass, (closing * (1 - PHYSICS.scenery.breakaway.mostWork)) ** 2));
    const push = mass * (closing - left) + (left * mass * piece.mass) / (mass + piece.mass);
    vehicle.strike(away.multiplyScalar(-push), point.x, point.y, point.z, this.physics);
  }

  /** Moves everything that leans over or swings. */
  private bend(dt: number): void {
    let still = false;
    for (const item of this.leaning) {
      const { thing, lean } = item;
      if (thing.kind === 'marker') for (const v of this.vehicles) item.bent = Math.max(item.bent, flattened(thing, lean!, v));
      if (!lean!.tick(item.bent, dt)) {
        this.reset(item);
        still = true;
      }
      item.bent = 0;
    }
    if (still) this.leaning = this.leaning.filter((i) => i.lean);
  }

  /** Once per frame: shows the pieces `alpha` (0..1) of the way between the last two ticks. */
  present(alpha: number): void {
    for (const i of this.leaning) i.lean!.present(alpha);
    for (const i of this.loose) i.piece!.present(alpha);
  }

  /** Puts everything back up, when the car has been put somewhere else. */
  restore(): void {
    for (const i of [...this.leaning, ...this.loose]) this.reset(i);
    this.leaning = [];
    this.loose = [];
    this.near = [];
    this.lookedX = Infinity;
    this.bodies = []; // forget where the vehicle was: it has not driven from there to its new place
  }

  private reset(item: Item): void {
    item.piece?.freeze();
    item.piece = item.lean = null;
    item.bent = 0;
    item.thing.stand();
  }

  dispose(): void {
    this.restore();
    this.items.clear();
  }
}

function watch(thing: Breakable): Item {
  const slabs = slabsOf(thing, thing.posts.map(() => PHYSICS.scenery.breakaway.stump.least));
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), thing.yaw);
  const points = pointsOn(slabs, new THREE.Vector3()).map((p) => p.applyQuaternion(turn));
  const radius = Math.max(...points.map((p) => p.length()));
  for (const p of points) p.add(foot.set(thing.x, thing.y, thing.z));
  return { thing, points, radius, lean: null, bent: 0, piece: null };
}

/** Where a vehicle has reached furthest into something that stands. */
const contact = { depth: 0, point: new THREE.Vector3(), away: new THREE.Vector3() };

/** Fills in `contact`. False if they do not touch. */
function deepest(item: Item, vehicle: Bodywork): boolean {
  contact.depth = 0;
  for (const p of item.points) {
    const d = vehicle.distance(p.x, p.y, p.z, way);
    if (-d <= contact.depth) continue;
    contact.depth = -d;
    contact.point.copy(p);
    contact.away.copy(way);
  }
  return contact.depth > 0;
}

/** How far a marker post has to lie down to be out of the vehicle's way, radians. */
function flattened(thing: Breakable, lean: Leaning, vehicle: Bodywork): number {
  const { top } = thing.posts[0]!;
  let most = 0;
  for (const { from, to, belly } of vehicle.above(thing.x, thing.z, lean.dirX, lean.dirZ)) {
    const gap = belly - thing.y;
    if (to <= 0 || gap > top) continue;
    // it lies well below a low floor, but only brushes along a high one
    const reaches = gap * lerp(LIES_AT, 1, smoothstep(...HIGH_FLOOR, gap / top));
    const down = Math.acos(clamp(reaches / top, 0.05, 1));
    // the bumper has gone past its foot by `to`
    if (from <= 0) most = Math.max(most, Math.min(down, Math.atan2(to, Math.max(gap, 0.05))));
    // everything has gone past its foot, but the tip is still caught under it
    else if (from < top * Math.sin(lean.angle) && lean.angle > Math.atan2(from, gap)) most = Math.max(most, down);
  }
  return most;
}

const way = new THREE.Vector3();
const foot = new THREE.Vector3();
const velocity = new THREE.Vector3();
const spin = new THREE.Vector3();
const tilt = new THREE.Quaternion();
