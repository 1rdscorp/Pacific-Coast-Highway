/**
 * A sign that has been knocked off its stumps: a rigid body that tumbles over the real ground and stays where it comes to rest.
 *
 * The physics engine lets it touch the ground and what stands on it, but no vehicles. Thin posts that a car runs into at speed
 * end up inside its solid shape within one tick, and an engine that has to sort that out catches the car or throws it up.
 * Instead, points on the sign are pushed out of the bodywork here, and only the sign feels that.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import { SmoothPose } from '../vehicles/SmoothPose';
import type { Bodywork } from './Bodywork';
import { pointsOn, slabsOf, weigh, type Breakable } from './Breakable';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

/** Points inside the bodywork are brought out at this many metres per second for each metre of depth, up to a limit. */
const PUSH_OUT = 12;
const PUSH_OUT_MOST = 3;
/** Passes over all touching points per tick, until pushing one no longer moves another back in. */
const PASSES = 6;
/** Pushed along by a moving vehicle for this long, it is let go and passes under or through. Seconds, and metres per second. */
const LET_GO = 3;
const MOVING = 1;
/** After this long on the ground it is slowed down more and more: bushes would catch it on a bank too steep to lie on. Seconds. */
const CALM_FROM = 2.5;
const CALM = 2;
/** How often it is checked whether it has come to rest, and whether the ground is still below it, ticks. */
const CHECK = 30;
/** Having moved and turned less than this since the last check it lies still, or it would tremble on rough ground for ever. */
const STILL = { metres: 0.01, radians: 0.03, speed: 0.4 };
/**
 * A plate that has come to rest upright on its edge (steeper than `steep`: 0 is upright, 1 flat; its middle so many metres up) is
 * tipped over at so many radians per second. After a few tries it may stay, because it could be leaning on a rail.
 */
const ON_EDGE = { steep: 0.3, up: 0.3, speed: 0.8, tries: 4 };
/** Closer to the ground than this it counts as sliding on it, and this far into it it has slipped through, metres. */
const SLIDING = 1.5;
const SUNK_IN = 0.3;
/** Looks for the ground from this far below its middle, so that a bridge deck it has fallen past is not taken for it. Metres. */
const UNDER = 3;
/** Below this height it lies in the sea, out of sight, metres. */
const DROWNED = -3;

/** A point of the piece that touches bodywork, or is about to. */
interface Touch {
  /** From the centre of mass. */
  arm: THREE.Vector3;
  /** The way out of the bodywork. */
  away: THREE.Vector3;
  /** Velocity of the vehicle there, m/s. */
  vehicle: THREE.Vector3;
  /** How fast the piece turns per unit of push. */
  swing: THREE.Vector3;
  /** Kilograms that a push at this point has to move. */
  mass: number;
  /** The slowest it may move out of the vehicle, m/s. */
  least: number;
  push: number;
}

export class LoosePiece {
  /** Centre of mass, map coordinates. */
  readonly at = new THREE.Vector3();
  readonly mass: number;
  /** No part of it is further from the centre of mass than this. */
  readonly radius: number;
  private body: RAPIER.RigidBody | null;
  private readonly inertia: THREE.Vector3;
  private readonly area: number;
  private readonly points: THREE.Vector3[];
  private readonly touches: Touch[];
  private readonly pose = new SmoothPose();
  /** Undoes the pose it had while it was standing. */
  private readonly unstand: THREE.Matrix4;
  private ticks = 0;
  /** Where it was at the last check, and at how many checks in a row it had not moved. Once is not enough: it may be at the top of a swing. */
  private readonly checked = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
  private calm = 0;
  private tipped = 0;
  private untouched = true;
  /** For how long vehicles have been pushing it, and for how long it has been sliding since. Seconds. */
  private pushed = 0;
  private slid = 0;
  /** Its picture has to be moved once more. */
  private stale = true;

  /**
   * The posts have been cut at `heights`. `tilt` is how far it was leaning over when it came loose, turned about its foot, and
   * `shift` how far the vehicle has already carried it, metres.
   */
  constructor(
    private readonly physics: PhysicsWorld, private readonly ground: Ground, private readonly thing: Breakable,
    heights: number[], tilt: THREE.Quaternion, shift: THREE.Vector3,
  ) {
    const slabs = slabsOf(thing, heights);
    const { mass, centre, inertia } = weigh(slabs);
    this.mass = mass;
    this.inertia = inertia;
    this.points = pointsOn(slabs, centre);
    this.radius = Math.max(...this.points.map((p) => p.length()));
    const vector = () => new THREE.Vector3();
    this.touches = this.points.map(() => ({ arm: vector(), away: vector(), vehicle: vector(), swing: vector(), mass: 0, least: 0, push: 0 }));
    this.area = slabs.reduce((sum, s) => sum + s.width * s.height * (s.shape === 'diamond' ? 0.5 : 1), 0);

    const foot = new THREE.Vector3(thing.x, thing.y, thing.z);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), thing.yaw);
    const stood = centre.clone().applyQuaternion(turn).add(foot);
    this.unstand = new THREE.Matrix4().compose(stood, turn, new THREE.Vector3(1, 1, 1)).invert();
    turn.premultiply(tilt);
    this.at.copy(centre).applyQuaternion(turn).add(foot);
    this.pose.jump(this.at.x, this.at.y, this.at.z, turn);
    this.at.add(shift);
    this.pose.record(this.at.x, this.at.y, this.at.z, turn);

    const { world } = physics;
    const { friction, loose } = PHYSICS.scenery.breakaway;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(physics.toLocalX(this.at.x), this.at.y, physics.toLocalZ(this.at.z)).setRotation(turn)
      .setAdditionalMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 })
      .setAngularDamping(loose.spinDamping).setCcdEnabled(true));
    for (const s of slabs) {
      const diamond = s.shape === 'diamond';
      const half = diamond ? Math.SQRT1_2 / 2 : 0.5; // its sides are shorter than it is wide
      const shape = RAPIER.ColliderDesc.cuboid(s.width * half, s.height * half, s.depth / 2)
        .setTranslation(s.x - centre.x, s.y - centre.y, s.z - centre.z).setDensity(0)
        .setFriction(friction).setRestitution(loose.bounce).setCollisionGroups(COLLIDES.loose);
      if (diamond) shape.setRotation({ x: 0, y: 0, z: Math.sin(Math.PI / 8), w: Math.cos(Math.PI / 8) });
      world.createCollider(shape, this.body);
    }
    this.body.recomputeMassPropertiesFromColliders(); // without this Rapier thinks it weighs nothing
  }

  /** Lying still. */
  get resting(): boolean {
    return !this.body || this.body.isSleeping();
  }

  /** How it moves when it comes loose: metres and radians per second. */
  launch(velocity: THREE.Vector3, spin: THREE.Vector3): void {
    this.body?.setLinvel(velocity, true);
    this.body?.setAngvel(spin, true);
  }

  /** Call after every physics step. */
  tick(vehicles: readonly Bodywork[], dt: number): void {
    const { body, physics } = this;
    if (!body) return;
    if (!body.isSleeping()) {
      this.ticks++;
      body.translation(this.at);
      this.at.x = physics.toMapX(this.at.x);
      this.at.z = physics.toMapZ(this.at.z);
      body.rotation(turn);
      this.pose.record(this.at.x, this.at.y, this.at.z, turn);
      this.stale = true;
    }
    if (this.shove(vehicles, dt)) this.slid = 0;
    else if (this.ticks % CHECK === 0 && !this.resting) this.check(body, CHECK * dt);
  }

  /** Air drag, and the push of any vehicle it touches. True if there is one. */
  shove(vehicles: readonly Bodywork[], dt: number): boolean {
    const { body } = this;
    if (!body) return false;
    let near = false;
    for (const v of vehicles) near ||= v.middle.distanceTo(this.at) < v.radius + this.radius;
    if (!near) this.pushed = 0;
    if (!near && body.isSleeping()) return false;
    body.linvel(velocity);
    body.angvel(spin);
    velocity.divideScalar(1 + (PHYSICS.scenery.breakaway.loose.air * this.area * velocity.length() * dt) / this.mass);
    let touching = false;
    if (near && this.pushed < LET_GO) {
      for (const v of vehicles) {
        if (!this.pushedBy(body, v, dt)) continue;
        touching = true;
        if (v.speed > MOVING) this.pushed += dt;
      }
    }
    if (touching) this.untouched = false;
    else if (body.isSleeping()) return false;
    body.setLinvel(velocity, touching);
    body.setAngvel(spin, touching);
    return touching;
  }

  /** Changes `velocity` and `spin` so that no point moves further into the bodywork. */
  private pushedBy(body: RAPIER.RigidBody, vehicle: Bodywork, dt: number): boolean {
    body.rotation(turn);
    unturn.copy(turn).invert();
    vehicle.tiltTowards(this.at.x, this.at.z);
    let count = 0;
    for (const p of this.points) {
      const t = this.touches[count]!;
      t.arm.copy(p).applyQuaternion(turn);
      const x = this.at.x + t.arm.x;
      const y = this.at.y + t.arm.y;
      const z = this.at.z + t.arm.z;
      const d = vehicle.distance(x, y, z, t.away);
      vehicle.velocityAt(x, y, z, t.vehicle);
      const closing = -relative(t).dot(t.away);
      if (d > Math.max(0, closing * dt)) continue;
      // still outside: it may come as close as the surface. Inside: it has to come out.
      t.least = d > 0 ? -d / dt : Math.min(-d * PUSH_OUT, PUSH_OUT_MOST);
      if (this.untouched) t.least = Math.max(t.least, PHYSICS.scenery.breakaway.loose.thrown * closing);
      t.mass = 1 / (1 / this.mass + this.swing(t.arm, t.away, t.swing));
      t.push = 0;
      count++;
    }
    for (let pass = 0; pass < PASSES; pass++) {
      for (let k = 0; k < count; k++) {
        const t = this.touches[k]!;
        const push = Math.max(0, t.push + (t.least - relative(t).dot(t.away)) * t.mass);
        velocity.addScaledVector(t.away, (push - t.push) / this.mass);
        spin.addScaledVector(t.swing, push - t.push);
        t.push = push;
      }
    }
    let touching = false;
    for (let k = 0; k < count; k++) {
      const t = this.touches[k]!;
      if (t.push <= 0) continue;
      touching = true;
      // a little rubbing
      const along = relative(t);
      along.addScaledVector(t.away, -along.dot(t.away));
      const speed = along.length();
      if (speed < 0.01) continue;
      along.divideScalar(-speed);
      const rub = Math.min(PHYSICS.scenery.breakaway.loose.slippery * t.push, speed / (1 / this.mass + this.swing(t.arm, along, t.swing)));
      velocity.addScaledVector(along, rub / this.mass);
      spin.addScaledVector(t.swing, rub);
    }
    return touching;
  }

  /** How the piece starts to turn when it is pushed at `arm`. Returns how fast that moves the point itself. */
  private swing(arm: THREE.Vector3, way: THREE.Vector3, out: THREE.Vector3): number {
    twist.copy(arm).cross(way);
    out.copy(twist).applyQuaternion(unturn).divide(this.inertia).applyQuaternion(turn);
    return out.dot(twist);
  }

  /** Lets it lie once it is still, forgets it in the sea, and puts it back on top if it has slipped through the ground. */
  private check(body: RAPIER.RigidBody, seconds: number): void {
    const { at, checked } = this;
    const creep = STILL.metres * Math.max(1, this.slid); // the longer it slides, the sooner something holds it
    const same = at.distanceTo(checked.at) < creep && turn.angleTo(checked.turn) < STILL.radians;
    checked.at.copy(at);
    checked.turn.copy(turn);
    const g = this.ground.sample(at.x, at.z, at.y - UNDER);
    if (g && at.y < g.height + SLIDING) this.slid += seconds;
    body.setLinearDamping(CALM * Math.max(0, this.slid - CALM_FROM) ** 2);
    if (at.y < DROWNED) {
      this.freeze();
      return;
    }
    if (g && at.y < g.height - SUNK_IN) {
      body.setTranslation({ x: this.physics.toLocalX(at.x), y: g.height + SUNK_IN, z: this.physics.toLocalZ(at.z) }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.calm = same && velocity.length() < STILL.speed ? this.calm + 1 : 0;
    if (this.calm < 2) return;
    const face = gap.set(0, 0, 1).applyQuaternion(turn);
    const steep = g ? Math.abs(face.x * g.nx + face.y * g.ny + face.z * g.nz) : 1;
    if (g && steep < ON_EDGE.steep && at.y > g.height + ON_EDGE.up && this.tipped < ON_EDGE.tries) {
      this.tipped++;
      this.calm = 0;
      body.setAngvel(gap.set(-face.z, 0, face.x).multiplyScalar(ON_EDGE.speed * this.tipped * (face.y < 0 ? -1 : 1)), true); // the way it leans
    } else body.sleep();
  }

  /** Shows it `alpha` of the way between the last two ticks. */
  present(alpha: number): void {
    if (!this.stale) return;
    this.stale = !this.resting;
    this.pose.show(shown, this.stale ? alpha : 1, MAP);
    shown.updateMatrix();
    this.thing.move(shown.matrix.multiply(this.unstand));
  }

  /** From now on it is only a picture. */
  freeze(): void {
    if (this.body) this.physics.world.removeRigidBody(this.body);
    this.body = null;
  }
}

/** Velocity of a touching point seen from the vehicle. */
function relative(t: Touch): THREE.Vector3 {
  return gap.copy(spin).cross(t.arm).add(velocity).sub(t.vehicle);
}

/** SmoothPose answers in local coordinates. With the origin at zero those are map coordinates. */
const MAP = new FloatingOrigin();
const shown = new THREE.Object3D();
/** The piece at hand: how it moves and turns, which way round it is, and the opposite of that. */
const velocity = new THREE.Vector3();
const spin = new THREE.Vector3();
const turn = new THREE.Quaternion();
const unturn = new THREE.Quaternion();
const twist = new THREE.Vector3();
const gap = new THREE.Vector3();
