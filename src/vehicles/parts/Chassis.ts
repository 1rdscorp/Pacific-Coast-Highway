/**
 * A rigid body standing on its wheels: a car, or the tractor or the trailer of a truck.
 *
 * Rapier moves the body and handles everything it bumps into. The wheels are ours. Each feels for the ground with a ray;
 * then springs, dampers, tyres and spin are worked out in several small steps per physics tick, because a tyre answers far
 * faster than the body does. The forces, averaged over those steps, go to Rapier.
 *
 * Weight transfer is not a formula here. The tyres push at road level, below the centre of mass, so the body leans over,
 * presses the springs of one side down, and those wheels carry more.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { DRY, type Wetness } from '../../conditions/Wetness';
import { PHYSICS } from '../../config/physics';
import { clamp, damp, lerp, smoothstep } from '../../core/math';
import type { Ground } from '../../map/Ground';
import type { Surface } from '../../map/types';
import { COLLIDES, isStone, type PhysicsWorld } from '../../physics/PhysicsWorld';
import { isSealed } from './Tyre';
import { Wheel, type WheelSpec } from './Wheel';

/** The ray starts this far above the hub, so it still finds the ground when the wheel is pushed up into the body, metres. */
const RAY_ABOVE = 0.45;
/** At the end of its travel a wheel still hangs a little lower, because its stop gives way. The ray reaches this much further, metres. */
const HANGS = 0.1;
/** About once in a million, a ray slips through the seam between two triangles. For so many ticks the ground is taken to go on. */
const FORGIVEN = 2;
/** Most a tyre can carry, in multiples of its share at rest. Softens the hardest landings. */
const MOST_LOAD = 9;
/** The tread's own damping in seconds, which fades out above walking pace (m/s). Stops a car from rocking after it has stopped. */
const TREAD_DAMPING = 0.02;
const WALKING = 2.5;
/** Slip can wind up to this much standing still, and so much further per m/s of sliding. Else a skid would end with a jump back. */
const MOST_SLIP = 1.6;
const MOST_SLIP_PER_SPEED = 8;
/** From this brake torque on, N m, the suspension links feel the braking in full. */
const FIRM_BRAKE = 200;
/** Between these amounts of slip the force turns to point straight against the sliding. */
const TURNS_FROM = 1.5;
const TURNS_FULLY = 5;
/** Two axles closer together than this belong to one tandem, metres. */
const TANDEM = 2;
/** What the rim of a wheel does on rock. */
const { rim: RIM } = PHYSICS.offroad;
/** With its own "up" below this it lies on its side. Then the side walls of its tyres carry it, which are kneaded and sunk into the ground there: that swallows so much, N s/m, or it would rock on them for minutes. */
const LYING = { upright: 0.4, damping: 8000 };
/** Closer to the hub than this share of the radius there is ground where the spokes may see nothing: then one ray from above decides. */
const BURIED = 0.45;
/** Sand stops what rolls into it within so many small steps, or as soon as it can. At once, and the vehicle would shake. */
const GIVES_IN = 4;
/** Half-life of the slope that is smoothed like that, seconds. */
const SLANTS = 0.25;
/** What a trailer or tractor can do to this body at most, m/s^2 and rad/s^2. Anything beyond that is a crash and over at once. */
const MOST_PULL = 40;
/**
 * Share of the difference by which the idea of that pull is put right in every tick. The pull depends on what the wheels do, and the
 * wheels on the pull: taken over at once, the two would drive each other up. Above 0.6 a tractor with heavy axles starts to shake.
 */
const LEARNS = 0.35;

export class Chassis {
  readonly wheels: Wheel[];
  /** Speed of the centre of mass in the body's own directions, and how fast it turns to the left, at the start of the tick. */
  forward = 0;
  leftward = 0;
  yawRate = 0;
  /** How wet the ground is, 0 to 1. */
  private wet = 0;
  /** And the tyres, which have been in a creek. */
  soaked = 0;
  /** Its tyres are made for rocks. Those face in all directions, so the slope is that of the line from the rear wheels to the front ones then, smoothed: the rise per metre. */
  private readonly climbs: boolean;
  private rise = 0;
  /** What a loose object inside would feel: the push of road and air in the last tick, forwards and to the left, m/s^2. */
  accelerating = 0;
  cornering = 0;

  /**
   * How hard anything else pulled at this body in the last tick, as acceleration and as change of its turning: a trailer on the hitch,
   * or legs that it stands on. It goes on doing so in the next one, which the wheels have to know. Only worked out while `held`.
   */
  held = false;
  private readonly pulled = new Vector3();
  private readonly twisted = new Vector3();

  private readonly mass: number;
  private readonly aired: Wheel[];
  /** The first and the last axle, metres ahead of the centre of mass. */
  private readonly axles: { front: number; rear: number };
  /** How the body without its wheels gains speed upwards, nose down and over to the right, for each newton and newton metre: 3 x 3. */
  private readonly answer: number[][];
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly velocity = new Vector3();
  private readonly turning = new Vector3();
  /** Its own directions in the world. */
  readonly left = new Vector3();
  readonly up = new Vector3();
  readonly ahead = new Vector3();
  /** In one small step, and averaged over the tick. */
  private readonly force = new Vector3();
  private readonly torque = new Vector3();
  private readonly meanForce = new Vector3();
  private readonly meanTorque = new Vector3();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  constructor(
    private readonly physics: PhysicsWorld, readonly body: RAPIER.RigidBody,
    private readonly inertia: { pitch: number; yaw: number; roll: number },
    /** Newtons of air drag at 1 m/s. It grows with the square of the speed. */
    private readonly airDrag: number, specs: WheelSpec[],
    /** Newtons with which the air presses it onto the road at 1 m/s, over the front and over the rear axle. That grows in the same way. */
    private readonly downforce: { front: number; rear: number } = { front: 0, rear: 0 },
  ) {
    this.mass = body.mass();
    this.wheels = specs.map((s) => new Wheel(s));
    for (const w of this.wheels) {
      const { x, z } = w.spec;
      w.twin = this.wheels.find((q) => q.spec.z === z && q.spec.x === -x) ?? w;
      w.mate = this.wheels.find((q) => q !== w && q.spec.air && q.spec.x === x && Math.abs(q.spec.z - z) < TANDEM) ?? w;
    }
    this.aired = this.wheels.filter((w) => w.spec.air);
    this.climbs = this.wheels.every((w) => w.envelope);
    this.axles = { front: Math.max(...specs.map(({ z }) => z)), rear: Math.min(...specs.map(({ z }) => z)) };
    const m = [[this.mass, 0, 0], [0, inertia.pitch, 0], [0, 0, inertia.roll]];
    for (const { mass, x, z } of specs) [1, -z, x].forEach((a, i) => [1, -z, x].forEach((b, k) => { m[i]![k]! -= mass * a * b; }));
    this.answer = inverse(m);
  }

  get wheelsDown(): number {
    return this.wheels.reduce((n, w) => n + (w.load > 0 ? 1 : 0), 0);
  }

  /** Rise of the ground under the wheels per metre in the way the body points. The body itself dives when it brakes, on a level road too. */
  get slope(): number {
    if (this.climbs) return this.rise;
    f.set(0, 1e-6, 0);
    for (const w of this.wheels) if (w.touching) f.add(w.normal);
    return -(f.x * this.ahead.x + f.z * this.ahead.z) / f.y;
  }

  /** Puts the wheels under a body that has just been put down on the ground, rolling at `speed`. */
  reset(speed: number, surface: Surface): void {
    this.pulled.set(0, 0, 0);
    this.twisted.set(0, 0, 0);
    this.look();
    this.rise = this.ahead.y / Math.hypot(this.ahead.x, this.ahead.z);
    for (const w of this.wheels) {
      w.reset(speed);
      w.surface = surface;
    }
  }

  /** From the next tick on something pulls at the body with this force, newtons, at a point given from the centre of mass. World directions. */
  expect(pull: Vector3, at: Vector3): void {
    this.held = true;
    this.pulled.copy(pull).divideScalar(this.mass);
    cross.crossVectors(at, pull);
    const { left, up, ahead, inertia } = this;
    this.twisted.copy(left).multiplyScalar(cross.dot(left) / inertia.pitch).addScaledVector(up, cross.dot(up) / inertia.yaw).addScaledVector(ahead, cross.dot(ahead) / inertia.roll);
  }

  /** Compares how the body moves with what road and air should have made of it: the rest was somebody else's pull. */
  private feelPull(): void {
    if (!this.held) {
      this.pulled.set(0, 0, 0);
      this.twisted.set(0, 0, 0);
      return;
    }
    const { dt } = this.physics;
    f.copy(this.body.linvel()).sub(this.velocity);
    this.pulled.addScaledVector(f, LEARNS / dt).clampLength(0, MOST_PULL);
    f.copy(this.body.angvel()).sub(this.turning);
    this.twisted.addScaledVector(f, LEARNS / dt).clampLength(0, MOST_PULL);
  }

  /** Reads where the body is and how it moves. */
  private look(): void {
    const { body, left, up, ahead, turn } = this;
    this.at.copy(body.translation());
    turn.copy(body.rotation());
    this.velocity.copy(body.linvel());
    this.turning.copy(body.angvel());
    left.set(1, 0, 0).applyQuaternion(turn);
    up.set(0, 1, 0).applyQuaternion(turn);
    ahead.set(0, 0, 1).applyQuaternion(turn);
    this.forward = this.velocity.dot(ahead);
    this.leftward = this.velocity.dot(left);
    this.yawRate = this.turning.dot(up);
    for (const { spec, place } of this.wheels) place.copy(left).multiplyScalar(spec.x).addScaledVector(up, spec.y).addScaledVector(ahead, spec.z);
  }

  /** Velocity of a point that moves with the body, given from the centre of mass. The answer is only good until the next call. */
  speedAt(p: Vector3): Vector3 {
    return speed.crossVectors(this.turning, p).add(this.velocity);
  }

  /** How fast the ground passes under a wheel in the direction in which it rolls, m/s. Under one in the air it does so too, and that one shall come down turning as fast. */
  passing(w: Wheel): number {
    if (w.load > 0) return w.vx;
    const over = this.speedAt(w.place);
    return over.dot(this.ahead) * Math.cos(w.steer) + over.dot(this.left) * Math.sin(w.steer);
  }

  /** Finds the ground under every wheel. Call it once per tick, before anything that wants to know speeds and loads. */
  feel(ground: Ground, wetness: Wetness = DRY): void {
    this.feelPull();
    this.look();
    this.wet = Math.max(wetness.wet, this.soaked);
    const { at, up, ray, physics } = this;
    ray.dir = down.copy(up).negate();
    for (const w of this.wheels) {
      const { radius, travel } = w.spec;
      if (w.envelope) {
        this.feelAround(w, ground, wetness);
        continue;
      }
      ray.origin = from.copy(at).add(w.place).addScaledVector(up, RAY_ABOVE);
      const hit = physics.world.castRayAndGetNormal(ray, RAY_ABOVE + radius + travel.down + HANGS, true, undefined, COLLIDES.wheels, undefined, this.body);
      const found = !!hit && up.dot(hit.normal) > 0.2;
      w.missed = found ? 0 : w.missed + 1;
      w.touching = found || (w.touching && w.missed <= FORGIVEN);
      if (!w.touching) continue;
      if (hit && found) {
        w.normal.copy(hit.normal);
        w.gap = hit.timeOfImpact - RAY_ABOVE;
      }
      // a leaning body swings round a point above the road, its roll centre: seen from the body, the wheels move out to that side
      w.aside = (w.spec.jack * (w.twin.lift - w.lift)) / 2;
      w.contact.copy(w.place).addScaledVector(up, -w.gap).addScaledVector(this.left, w.aside);
      const [x, z] = [physics.toMapX(at.x + w.contact.x), physics.toMapZ(at.z + w.contact.z)];
      const under = ground.sample(x, z, at.y + w.contact.y + 0.5);
      w.surface = under?.surface ?? w.surface;
      w.fromMiddle = under?.onRoad ? under.d : null;
      w.depth = under ? wetness.depth(under, x, z) : 0;
      if (found) w.gap -= PHYSICS.surfaces[w.surface].bumps * bumps(x, z);
    }
    if (this.climbs) this.rise += (this.slant() - this.rise) * damp(SLANTS, physics.dt);
  }

  /** How much higher the ground is under the front wheels than under the rear ones, per metre between them. */
  private slant(): number {
    f.set(0, 0, 0);
    for (const w of this.wheels) {
      if (!w.touching) return this.rise;
      f.addScaledVector(w.contact, w.spec.z > 0 ? 1 : -1);
    }
    return f.y / Math.hypot(f.x, f.z);
  }

  /** Finds the ground all round a tyre that is made for rocks. */
  private feelAround(w: Wheel, ground: Ground, wetness: Wetness): void {
    const { at, up, ray, physics, left } = this;
    const { spec, envelope } = w;
    const { radius, travel, beam } = spec;
    w.aside = ((spec.jack * (w.twin.lift - w.lift)) / 2) * (beam ? beam.aside : 1);
    const angle = w.steer + spec.toe * w.lift;
    w.axle.copy(left).multiplyScalar(Math.cos(angle)).addScaledVector(this.ahead, -Math.sin(angle));
    if (beam) w.axle.addScaledVector(up, (w.lift - w.twin.lift) / (spec.x - w.twin.spec.x)).normalize();
    w.up.copy(up);
    w.base.copy(w.place).addScaledVector(left, w.aside);
    hub.copy(w.base).addScaledVector(up, w.lift);
    // on a road one ray from above does, and tells the same
    const road = w.fromMiddle !== null && isSealed(w.surface);
    let found = !road && envelope!.look(physics, this.body, at, hub, w.axle, up);
    if (!found || envelope!.nearest < BURIED) {
      ray.origin = from.copy(at).add(w.place).addScaledVector(up, RAY_ABOVE);
      const hit = physics.world.castRayAndGetNormal(ray, RAY_ABOVE + radius + travel.down + HANGS, true, undefined, COLLIDES.wheels, undefined, this.body);
      const gap = hit ? hit.timeOfImpact - RAY_ABOVE + w.lift : Infinity;
      // elsewhere only if the wheel is so deep in the ground that its spokes may begin inside it
      if (hit && up.dot(hit.normal) > 0.2 && (road || gap < BURIED * radius)) {
        envelope!.plain(hub, w.axle, up, normal.copy(hit.normal as Vector3), from.copy(hub).addScaledVector(up, -gap));
        found = true;
      } else if (road) found = envelope!.look(physics, this.body, at, hub, w.axle, up);
    }
    w.missed = found ? 0 : w.missed + 1;
    w.touching = found;
    w.bump = 0;
    if (!found) return;
    envelope!.press(hub);
    w.squash = envelope!.squash;
    if (envelope!.squash > 0) w.normal.copy(envelope!.normal);
    this.touch(w, hub);
    const [x, z] = [physics.toMapX(at.x + w.contact.x), physics.toMapZ(at.z + w.contact.z)];
    const under = ground.sample(x, z, at.y + w.contact.y + 0.5);
    const on = road ? undefined : physics.world.getCollider(envelope!.on) as RAPIER.Collider | undefined;
    w.surface = on && isStone(on) ? 'rock' : under?.surface ?? w.surface;
    w.fromMiddle = under?.onRoad ? under.d : null;
    w.depth = under ? wetness.depth(under, x, z) : 0;
    w.bump = PHYSICS.surfaces[under?.surface ?? w.surface].bumps * bumps(x, z); // not those of a rock that lies there: it would jump where the tyre comes up on it
  }

  /** Where such a tyre rests on the ground: in the plane of the wheel, which leans with the body or the beam, and to the side where more of it is pressed. */
  private touch(w: Wheel, middle: Vector3): void {
    f.copy(w.normal).addScaledVector(w.axle, -w.normal.dot(w.axle)).normalize();
    w.contact.copy(middle).addScaledVector(f, w.squash - w.spec.radius).addScaledVector(w.axle, w.envelope!.shift);
    w.arm.subVectors(w.contact, middle);
  }

  /** How hard the ground pushes against such a tyre, and which way. */
  private wrap(w: Wheel, h: number): void {
    const { spec, envelope, normal: n } = w;
    const { up } = this;
    w.load = w.squash = 0;
    w.base.addScaledVector(this.speedAt(w.place), h);
    if (!w.touching || !envelope) return;
    hub.copy(w.base).addScaledVector(up, w.lift - w.bump);
    envelope.press(hub);
    const over = this.speedAt(hub).addScaledVector(up, w.climb);
    w.squash = envelope.squash;
    f.set(0, 0, 0);
    if (w.squash > 0) {
      const closing = -over.dot(envelope.normal);
      f.addScaledVector(envelope.normal, clamp(w.squash * w.stiff * (1 + (closing * spec.tyreDamping) / spec.weight), 0, MOST_LOAD * spec.weight));
    }
    const { rimSpring, sideSpring } = spec.envelope!;
    if (envelope.bang > 0) {
      const closing = -over.dot(envelope.blow);
      f.addScaledVector(envelope.blow, Math.min(envelope.bang * rimSpring * clamp(1 + RIM.gives * closing, RIM.least, RIM.most), RIM.carries * spec.weight));
    }
    if (envelope.aside > 0) {
      const closing = -over.dot(envelope.nudge);
      envelope.aside += closing * h;
      f.addScaledVector(envelope.nudge, clamp(envelope.aside * sideSpring + closing * (up.y < LYING.upright ? LYING.damping : spec.tyreDamping), 0, MOST_LOAD * spec.weight));
    }
    w.load = f.length();
    if (w.load < 1e-6) {
      w.load = 0;
      return;
    }
    n.copy(f).divideScalar(w.load);
    this.touch(w, from.copy(w.place).addScaledVector(this.left, w.aside).addScaledVector(up, w.lift));
  }

  /**
   * Moves springs, tyres and wheels on by one tick and pushes the body. `spin` is called in every small step (its length in
   * seconds is the argument) and has to turn every wheel with `turnWheel`: it knows about engine and gears.
   */
  advance(spin: (h: number) => void): void {
    const { substeps, gravity } = PHYSICS.world;
    const { body, force, torque, meanForce, meanTorque, velocity, turning, left, up, ahead, inertia, downforce } = this;
    const h = this.physics.dt / substeps;
    meanForce.set(0, 0, 0);
    meanTorque.set(0, 0, 0);
    for (let k = 0; k < substeps; k++) {
      force.set(0, 0, 0);
      torque.set(0, 0, 0);
      for (const w of this.wheels) w.tilt = w.lift - w.twin.lift;
      for (const w of this.wheels) {
        this.press(w, h);
        this.grip(w, h);
      }
      spin(h);
      for (const w of this.wheels) this.push(w);
      force.addScaledVector(velocity, -this.airDrag * velocity.length());
      if (downforce.front || downforce.rear) {
        // most of it is made by the air between the car and the road: with wheels off the ground, as when it climbs up on a rail, it is gone
        const flow = this.wheels.every((w) => w.touching) ? Math.max(0, velocity.dot(ahead)) ** 2 : 0;
        force.addScaledVector(up, -(downforce.front + downforce.rear) * flow);
        torque.addScaledVector(left, (downforce.front * this.axles.front + downforce.rear * this.axles.rear) * flow); // positive lowers the nose
      }
      this.bounce(h);
      meanForce.addScaledVector(force, 1 / substeps);
      meanTorque.addScaledVector(torque, 1 / substeps);
      // where the body will be heading by the next small step; Rapier makes the real move
      velocity.addScaledVector(force, h / this.mass);
      velocity.y -= gravity * h;
      const [pitch, yaw, roll] = [torque.dot(left) / inertia.pitch, torque.dot(up) / inertia.yaw, torque.dot(ahead) / inertia.roll];
      turning.addScaledVector(left, pitch * h).addScaledVector(up, yaw * h).addScaledVector(ahead, roll * h);
      if (!this.held) continue;
      velocity.addScaledVector(this.pulled, h);
      turning.addScaledVector(this.twisted, h);
    }
    if (this.aired.length) this.fillSprings(this.physics.dt);
    body.resetForces(false);
    body.resetTorques(false);
    body.addForce(meanForce, true);
    body.addTorque(meanTorque, true);
    // what a passenger feels, from road, air and trailer together
    if (this.held) meanForce.addScaledVector(this.pulled, this.mass);
    this.accelerating = meanForce.dot(ahead) / this.mass;
    this.cornering = meanForce.dot(left) / this.mass;
  }

  /** For `spin` in `advance`: something else pulls at the body as well in this small step, newtons, at a point given from the centre of mass. World directions. */
  pull(force: Vector3, at: Vector3): void {
    this.force.add(force);
    this.torque.add(cross.crossVectors(at, force));
  }

  /** Air springs: the two axles of a tandem even out their push, and the body comes back to its height after its weight has changed. */
  private fillSprings(dt: number): void {
    let low = 0;
    for (const w of this.aired) low += w.lift / this.aired.length;
    const push = (w: Wheel) => w.set + w.spring * w.lift;
    const wanted = this.aired.map((w) => w.set + ((push(w.mate) - push(w)) / 2) * Math.min(1, dt / w.spec.air!.share) + w.spring * low * (dt / w.spec.air!.level));
    this.aired.forEach((w, i) => w.carry(wanted[i]!));
  }

  /** Tyre as a spring, and suspension. */
  private press(w: Wheel, h: number): void {
    const { spec } = w;
    const { gravity } = PHYSICS.world;
    const rate = w.climb;
    if (w.envelope) this.wrap(w, h);
    else this.stand(w, h);
    const { bump, rebound, knee, above } = spec.damping;
    const pace = Math.abs(rate);
    const damping = Math.sign(rate) * (Math.min(pace, knee) + Math.max(0, pace - knee) * above) * (rate > 0 ? bump : rebound);
    let stops = stopped(spec, w.lift);
    if (spec.beam) {
      // the stops of a beam axle sit between the wheels, and each holds both of them
      const [middle, half] = [(w.lift + w.twin.lift) / 2, ((w.lift - w.twin.lift) / 2) * spec.beam.stops];
      const [own, other] = [stopped(spec, middle + half), stopped(spec, middle - half)];
      stops = (own + other + (own - other) * spec.beam.stops) / 2;
    }
    // the links carry a part of the sideways and braking force straight into the body, past the springs
    const links = spec.jack * w.fy - spec.antiDive * w.fx * Math.min(1, w.brake / FIRM_BRAKE);
    let bar = w.bar * w.tilt + (spec.rollDamping ?? 0) * (w.climb - w.twin.climb);
    if (spec.stiffens) bar += Math.sign(w.tilt) * spec.stiffens.more * Math.max(0, Math.abs(w.tilt) - spec.stiffens.from);
    w.strut = w.set - spec.mass * gravity + w.spring * w.lift + damping + bar + stops + links;
  }

  /** The tyre of a wheel for roads, as a spring against the plane below it. */
  private stand(w: Wheel, h: number): void {
    const { spec } = w;
    const { up } = this;
    const rate = w.climb;
    const facing = w.normal.dot(up);
    w.load = 0;
    if (w.touching) {
      const opening = this.speedAt(w.contact).dot(w.normal) / facing;
      w.gap += opening * h;
      w.squash = spec.radius - (w.gap + w.lift) * facing;
      if (w.squash > 0) w.load = clamp(w.squash * w.stiff - (opening + rate) * facing * spec.tyreDamping, 0, MOST_LOAD * spec.weight);
    } else w.squash = 0;
    if (spec.dual) {
      // when the axle tips over to this side, the outer tyre of the pair carries more than the inner one
      const tipped = (w.squash - w.twin.squash) / (spec.x - w.twin.spec.x);
      const uneven = w.load > 0 ? clamp((spec.tyreSpring / 2) * spec.dual * tipped / w.load, -1, 1) : 0;
      w.shift = (uneven * spec.dual) / 2;
    }
  }

  /**
   * Moves the wheels up and down against the body. Rapier's body weighs as much as the whole vehicle, wheels included. But they
   * need not follow it up and down, so what it would take to carry them along is given back to the body here.
   */
  private bounce(h: number): void {
    const { force, torque, up, answer, inertia } = this;
    const { gravity } = PHYSICS.world;
    const push = [force.dot(up) - this.mass * gravity * up.y, torque.dot(this.left), torque.dot(this.ahead)];
    if (this.held) {
      push[0]! += this.mass * this.pulled.dot(up);
      push[1]! += inertia.pitch * this.twisted.dot(this.left);
      push[2]! += inertia.roll * this.twisted.dot(this.ahead);
    }
    const [rise, pitch, roll] = answer.map((row) => row[0]! * push[0]! + row[1]! * push[1]! + row[2]! * push[2]!) as [number, number, number];
    for (const w of this.wheels) {
      const { mass, x, z } = w.spec;
      const body = rise - pitch * z + roll * x; // how fast the body gains speed upwards at this wheel
      w.climb += (((w.envelope ? w.raised : w.load * w.normal.dot(up)) - w.strut) / mass - gravity * up.y - body) * h;
      w.lift += w.climb * h;
      f.copy(up).multiplyScalar(mass * body);
      force.add(f);
      torque.add(cross.crossVectors(w.place, f));
    }
  }

  /** How the contact patch moves over the ground, and the force it gives if the wheel keeps turning as it does. */
  private grip(w: Wheel, h: number): void {
    const { spec, load, surface } = w;
    if (load <= 0) {
      w.pull = w.gain = w.most = w.fy = w.slip = w.along = w.across = 0;
      w.heft = spec.inertia;
      return;
    }
    if (w.envelope) w.ahead.crossVectors(w.axle, w.normal).normalize(); // up the face of a ledge that it stands against
    else {
      const angle = w.steer + spec.toe * w.lift;
      w.ahead.copy(this.ahead).multiplyScalar(Math.cos(angle)).addScaledVector(this.left, Math.sin(angle));
      w.ahead.addScaledVector(w.normal, -w.ahead.dot(w.normal)).normalize();
    }
    w.left.crossVectors(w.normal, w.ahead);
    const over = this.speedAt(w.contact);
    if (w.envelope) over.addScaledVector(this.up, w.climb); // on a steep face the wheel rolls up along it
    w.vx = over.dot(w.ahead);
    w.vy = over.dot(w.left) + (spec.jack * (w.twin.climb - w.climb)) / 2;

    // the tread is dragged along by the slip, and lets go again as fresh rubber rolls onto the road
    const { tyre, carcass } = spec;
    const { water } = w;
    tyre.wetted(load, surface, w.vx, w.depth > PHYSICS.wading.wets ? 1 : this.wet, w.depth, water);
    const r = w.rolling;
    const [slipX, slipY] = [w.spin * r - w.vx, -w.vy];
    // share of the old deformation lost per second, which is speed over the way it takes to build up
    const lossX = Math.abs(w.vx) * (carcass.along / (tyre.stiffAlong(load, surface) * water.stiffness));
    const lossY = Math.abs(w.vx) * (carcass.across / (tyre.stiffAcross(load, surface) * water.stiffness));
    w.fresh = 1 + lossX * h;
    w.along = (w.along + slipX * h) / w.fresh;
    w.across = (w.across + slipY * h) / (1 + lossY * h);
    const [mostX, mostY] = [tyre.mostAlong(load, surface) * water.grip, tyre.mostAcross(load, surface) * water.grip];
    const [kx, ky] = [carcass.along / mostX, carcass.across / mostY];
    const calm = TREAD_DAMPING / (1 + Math.abs(w.vx) / WALKING);
    let x = kx * (w.along + calm * (slipX - lossX * w.along));
    let y = ky * (w.across + calm * (slipY - lossY * w.across));
    let slip = Math.hypot(x, y);
    const sliding = Math.hypot(slipX, slipY);
    const most = MOST_SLIP + MOST_SLIP_PER_SPEED * sliding;
    if (slip > most) {
      const k = most / slip;
      w.along *= k;
      w.across *= k;
      x *= k;
      y *= k;
      slip = most;
    }
    w.slip = slip;
    if (slip < 1e-9) x = y = 0;
    else {
      x /= slip;
      y /= slip;
      const k = smoothstep(TURNS_FROM, TURNS_FULLY, slip);
      if (k > 0 && sliding > 0.01) {
        x += (slipX / sliding - x) * k;
        y += (slipY / sliding - y) * k;
      }
    }
    tyre.curve(slip, surface, curve, water.wet);
    w.most = mostX;
    w.pull = mostX * curve.force * x;
    w.fy = mostY * curve.force * y;
    const rise = (slip > 1e-3 ? (curve.force / slip) * (1 - x * x) : 1) + Math.max(0, curve.slope) * x * x;
    w.gain = mostX * kx * rise * r * (h / w.fresh + calm);
    w.heft = spec.inertia + h * r * w.gain;
  }

  /** Torque with which brake and ground hold a turning wheel back, N m. */
  drag(w: Wheel): number {
    const rolling = w.spec.tyre.rolling(w.surface) * lerp(1, PHYSICS.water.rolling, w.water.wet);
    return w.brake + (rolling - (w.spec.easier ?? 0)) * w.load * w.rolling;
  }

  /**
   * Force with which the water that a wheel pushes aside holds it back, N. A wheel behind another one finds less of it. A layer of one millimetre
   * weighs a kilogram per square metre.
   */
  private plough({ spec, depth, water, vx, surface }: Wheel): number {
    const { drag, behind, layer } = PHYSICS.water;
    const film = depth + (isSealed(surface) ? layer * water.wet : 0);
    return drag * (spec.steered ? 1 : behind) * film * spec.width * (spec.dual ? 2 : 1) * vx * Math.abs(vx);
  }

  /**
   * Force with which sand holds back a wheel that has sunk into it, N: it has to climb out of its own hole all the time. That is no torque on the wheel, so no engine helps against it, only a tyre
   * that sinks less. Standing still it holds as much as it has to.
   */
  private sinks({ spec, surface, load, vx }: Wheel): number {
    const most = spec.tyre.sinks(surface) * load;
    return most > 0 ? clamp((vx * load * PHYSICS.world.substeps) / (PHYSICS.world.gravity * this.physics.dt * GIVES_IN), -most, most) : 0;
  }

  /** Changes the spin of one wheel by a torque (N m), against its tyre, its brake and the drag of the ground. */
  turnWheel(w: Wheel, h: number, torque: number): void {
    const r = w.rolling;
    const before = w.spin;
    w.spin += (h * (torque - w.pull * r)) / w.heft;
    // a brake can stop a wheel but not turn it backwards
    const most = (h * this.drag(w)) / w.heft;
    w.spin -= clamp(w.spin, -most, most);
    const change = w.spin - before;
    w.along += (h * r * change) / w.fresh;
    w.fx = clamp(w.pull + w.gain * change, -w.most, w.most);
    w.angle += w.spin * h;
  }

  /** Hands the forces of one wheel to the body. */
  private push(w: Wheel): void {
    const { spec } = w;
    const { force, torque, up } = this;
    // along the strut: spring, damper and links, and the wheel's own weight, which Rapier has put on the body
    f.copy(up).multiplyScalar(w.strut + spec.mass * PHYSICS.world.gravity * up.y);
    force.add(f);
    torque.add(cross.crossVectors(from.copy(w.place).addScaledVector(this.left, w.aside), f));
    w.raised = w.borne;
    if (w.load <= 0) return;
    if (w.envelope) {
      // Whatever the ground does lengthways and sideways goes through the links into the body. What it does upwards lifts the wheel, and only the spring tells the body. Its lever goes through the
      // links again.
      f.copy(w.normal).multiplyScalar(w.load).addScaledVector(w.ahead, w.fx - this.plough(w) - this.sinks(w)).addScaledVector(w.left, w.fy);
      const lifts = f.dot(up);
      w.raised += lifts;
      f.addScaledVector(up, -lifts);
      force.add(f);
      torque.add(cross.crossVectors(w.contact, f));
      f.copy(up).multiplyScalar(lifts);
      torque.add(cross.crossVectors(from.subVectors(w.contact, from), f));
      torque.addScaledVector(w.normal, -this.twists(w));
      return;
    }
    // everything else goes through the links at road level
    f.copy(w.normal).addScaledVector(up, -w.normal.dot(up)).multiplyScalar(w.load);
    f.addScaledVector(w.ahead, w.fx - this.plough(w)).addScaledVector(w.left, w.fy);
    force.add(f);
    torque.add(cross.crossVectors(spec.dual ? from.copy(w.contact).addScaledVector(this.left, w.shift) : w.contact, f));
    torque.addScaledVector(w.normal, -this.twists(w));
  }

  /** Torque with which the side force turns the tread about the normal: it acts a little behind the middle, N m. */
  private twists({ spec, slip, vx, fy }: Wheel): number {
    return spec.trail * spec.tyre.longer * Math.max(0, 1 - slip / 3) * clamp(vx, -1, 1) * fy;
  }
}

/** Of a 3 x 3 matrix. */
function inverse(m: number[][]): number[][] {
  const at = (i: number, k: number): number => m[i % 3]![k % 3]!;
  const c = (i: number, k: number): number => at(i + 1, k + 1) * at(i + 2, k + 2) - at(i + 1, k + 2) * at(i + 2, k + 1);
  const size = at(0, 0) * c(0, 0) + at(0, 1) * c(0, 1) + at(0, 2) * c(0, 2);
  return [0, 1, 2].map((i) => [0, 1, 2].map((k) => c(k, i) / size));
}

/** With how much the bump stops push a wheel down that has been lifted so far from its place at rest, N. */
function stopped({ travel: { up, down, stop, rubber, metal } }: WheelSpec, lift: number): number {
  const pressed = Math.max(0, lift - up);
  return stop * (pressed + (metal - 1) * Math.max(0, pressed - rubber) + Math.min(0, lift + down));
}

/** Small bumps of the ground at a place on the map, about -1 to 1. Three crossing waves, 1.1 to 2.6 m long, look random enough. */
const bumps = (x: number, z: number): number => (Math.sin(2.2 * x + 0.9 * z) + Math.sin(3.9 * z - 1.3 * x) + Math.sin(4.7 * x + 3.1 * z)) / 2.2;

// scratch, reused so that driving makes hardly any garbage
const speed = new Vector3();
const from = new Vector3();
const down = new Vector3();
const f = new Vector3();
const cross = new Vector3();
const hub = new Vector3();
const normal = new Vector3();
const curve = { force: 0, slope: 0 };
