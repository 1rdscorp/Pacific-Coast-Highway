/**
 * One vehicle of the traffic as a solid thing: the body that the player can run into.
 *
 * On its path it is `guided`. It is an ordinary body with its real weight, but nothing pulls at it: no gravity, no ground, no forces. Before every
 * tick it is given exactly the velocity that takes it to its next place on the road. So whatever else its velocity is after the tick, somebody has
 * hit it, and the physics engine has already worked out that blow with the right weights and speeds on both sides.
 *
 * If the blow was more than tyres can hold, it comes `loose`: gravity, ground and guardrails count again, and it stands on simple wheels that roll,
 * slide and brake until it lies still. Then it is `resting`, which is the same as guided with a path that goes nowhere. It never sleeps in the sense
 * of the physics engine, so none of the trouble with sleeping bodies (docs/notes/rapier.md) can come up, and the next one who hits it moves it again.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, Quaternion, Vector3 } from 'three';
import { DRY, type Wetness } from '../conditions/Wetness';
import { PHYSICS } from '../config/physics';
import { clamp, lerp, smoothstep } from '../core/math';
import type { Ground } from '../map/Ground';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

const G = PHYSICS.world.gravity;
const RULES = PHYSICS.traffic;

/** What the body of a kind of vehicle is like. Places are given as in the models: from the point on the road under its middle, +x left, +y up, +z ahead. */
export interface TrafficShape {
  mass: number;
  /** Centre of mass, metres. */
  centre: { y: number; z: number };
  inertia: { pitch: number; yaw: number; roll: number };
  /** Corners of the solid parts, each of them convex: x, y, z, x, y, z... */
  shells: readonly Float32Array[];
  /** Where the tyres stand, what share of the weight is on each, and which of them the driver steers. Without any, like a motorcycle, it falls over when it comes loose. */
  wheels: readonly { x: number; z: number; share: number; steers: boolean }[];
}

export type TrafficState = 'off' | 'guided' | 'loose' | 'resting';

/** What a blow has done to it in one tick. World directions. Good until the next tick. */
export interface Blow {
  /** Change of its velocity, m/s, and how large that is. */
  readonly change: Vector3;
  readonly deltaV: number;
  /** Newton seconds. */
  readonly impulse: number;
}

/** How a wheel is doing while the body is loose. */
interface Stand { x: number; z: number; steers: boolean; load: number; spring: number; damper: number; lift: number; down: boolean }

/** Further from its next place than this, it is put there instead of pushed, metres. */
const JUMP = 3;
/** Share of the sideways and forward movement that a tyre takes away in one tick, as long as it does not slide. */
const BITES = 0.45;
/** A body that leans over further than this, as the cosine, does not stand on its wheels. */
const TOPPLED = 0.35;
/** A motorcycle that has been hit and leans less than this, 25 degrees, does not do so for longer than so many seconds. */
const BALANCES = 0.9;
const BALANCED = 0.4;
/** The physics engine measures velocities to about this, m/s. Any change beyond it is a touch. */
const NOTHING = 0.004;

export class TrafficBody {
  readonly rigid: RAPIER.RigidBody;
  state: TrafficState = 'off';
  /** What hit it in the last tick, or null. Weak touches count too: they do not throw it off its path, but its driver feels them. */
  blow: Blow | null = null;
  /** The sum of what has hit it since it was put down, m/s. */
  damage = 0;
  /** Bodies that are fixed to this one, like the trailer to its tractor: they come loose and rest together. */
  readonly mates: TrafficBody[] = [];
  /** Called when it comes loose. A tractor closes its hitch here: while both are guided, nothing has to hold the trailer. */
  onLoose: (() => void) | null = null;
  /** How far its driver turns the front wheels to the left while it is loose, radians. */
  steer = 0;

  /** Where it is, MAP coordinates, and how it moves: centre of mass after the last tick. */
  readonly at = new Vector3();
  readonly turn = new Quaternion();
  readonly velocity = new Vector3();
  readonly spin = new Vector3();

  private readonly goal = new Vector3();
  private readonly goalTurn = new Quaternion();
  /** The velocities it was given for this tick. */
  private readonly given = new Vector3();
  private readonly givenSpin = new Vector3();
  private readonly change = new Vector3();
  private readonly stands: Stand[];
  private readonly reach: number;
  private readonly shells: readonly RAPIER.Collider[];
  /**
   * A plain box around each shell. While it is loose it meets guardrails, walls, trees and rocks with these. To push something away from a rail the physics engine looks at a
   * single face of it, the one that is turned most squarely to the rail, and at no more than four corners of that. The shells have too many faces for it: when a camper van leans
   * by three degrees, that face is its side above the waist, which is higher than the rail, and nothing holds the van.
   */
  private readonly boxes: readonly RAPIER.Collider[];
  /** Seconds since it came loose, and since it has come to a stop. */
  private looseFor = 0;
  private quiet = 0;
  /** Its driver has had his foot on the brake since before it was hit. */
  private braked = false;
  /** It was still on the move when it was switched off. */
  private restless = false;
  /** The side to which a motorcycle falls, 1 is right and -1 left, and how long it has been upright, seconds. */
  private falls = -1;
  private upright = 0;
  /** How far beside its path it was when its driver took over again, and how much of that is left, 1 to 0. */
  private readonly off = new Vector3();
  private readonly offTurn = new Quaternion();
  private back = 0;
  private backFor = 1;
  private bounce = -1;

  constructor(private readonly physics: PhysicsWorld, private readonly ground: Pick<Ground, 'sample'>, readonly shape: TrafficShape, private readonly wetness: Wetness = DRY) {
    const { mass, centre, inertia, shells, wheels } = shape;
    const { world } = physics;
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setEnabled(false).setGravityScale(0).setSoftCcdPrediction(0.2)
      .setAdditionalMassProperties(mass, { x: 0, y: 0, z: 0 }, { x: inertia.pitch, y: inertia.yaw, z: inertia.roll }, { x: 0, y: 0, z: 0, w: 1 }));
    this.rigid.userData = this;
    const add = (part: RAPIER.ColliderDesc, { x, y, z }: Vector3): RAPIER.Collider => world.createCollider(
      part.setTranslation(x, y - centre.y, z - centre.z).setDensity(0).setFriction(RULES.friction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), this.rigid);
    this.shells = shells.map((s) => add(
      RAPIER.ColliderDesc.convexHull(s)!.setCollisionGroups(COLLIDES.guided).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), new Vector3()));
    this.boxes = shells.map((s) => {
      const box = new Box3().setFromArray(s);
      const { x, y, z } = box.getSize(new Vector3()).divideScalar(2);
      return add(RAPIER.ColliderDesc.cuboid(x, y, z).setCollisionGroups(COLLIDES.boxes).setEnabled(false), box.getCenter(new Vector3()));
    });
    this.rigid.recomputeMassPropertiesFromColliders(); // without this Rapier thinks it weighs nothing
    const { swings, damping } = RULES.springs;
    const pace = 2 * Math.PI * swings;
    this.stands = wheels.map(({ x, z, share, steers }) => ({ x, z: z - centre.z, steers, load: mass * G * share, spring: mass * share * pace * pace, damper: 2 * damping * mass * share * pace, lift: 0, down: false }));
    this.reach = Math.max(1, ...shells.flatMap((s) => Array.from({ length: s.length / 3 }, (_, k) => Math.abs(s[3 * k + 2]! - centre.z))));
  }

  /** Puts it down somewhere, MAP coordinates of the point on the road under its middle. It moves on with the next call of `guide`. */
  place(at: Vector3, turn: Quaternion): void {
    this.aim(at, turn);
    this.back = 0;
    this.damage = 0;
    this.blow = null;
    this.hold('guided');
    this.jump();
  }

  /** Where it has to be at the end of the coming tick. Once per tick while it is guided. */
  guide(at: Vector3, turn: Quaternion): void {
    this.aim(at, turn);
  }

  /** Nobody can touch it any more. One that is off its path stays where it is, and can `lie` there again. */
  switchOff(): void {
    this.restless = this.state === 'loose';
    this.rest();
    this.state = 'off';
    this.rigid.setEnabled(false);
  }

  /** Solid again as a wreck, in the place where it was when it was switched off. If it was still on the move then, it settles down from there. */
  lie(): void {
    this.hold('resting');
    this.jump();
    if (this.restless) this.comeLoose();
  }

  /** How fast a point of it, MAP coordinates, moved before anything touched it in the last tick, m/s. */
  movedAt(point: Vector3, out: Vector3): Vector3 {
    return out.copy(point).sub(this.at).cross(this.givenSpin).negate().add(this.given);
  }

  /** Its driver has it under control again: from here it goes back to the path that `guide` gives, within so many seconds. */
  regain(at: Vector3, turn: Quaternion, seconds: number): void {
    this.aim(at, turn);
    this.off.copy(this.at).sub(this.goal);
    this.offTurn.copy(this.goalTurn).invert().multiply(this.turn);
    this.back = 1;
    this.backFor = seconds;
    this.hold('guided');
  }

  /** All its wheels are on the ground. Never true for a motorcycle that has come loose. */
  get onWheels(): boolean {
    return this.stands.length > 0 && this.stands.every((w) => w.down);
  }

  /** It stands on all its wheels and slides nowhere, so its driver could go on. */
  get drivable(): boolean {
    ahead.set(0, 0, 1).applyQuaternion(this.turn);
    const along = this.velocity.dot(ahead);
    return this.onWheels && this.spin.length() < 0.25 && this.velocity.lengthSq() - along * along < 0.25;
  }

  /** How far its brake pedal is down, 0 to 1. */
  get pedal(): number {
    const { stunned, brakes } = RULES.driver;
    if (this.state !== 'loose') return 0;
    return this.braked || this.looseFor > stunned ? brakes : 0;
  }

  /** How fast it and somebody else come closer, m/s. Slow bumps bounce more than fast ones, so it wants to know before they meet. */
  expect(closing: number): void {
    const { slow, fast, fades } = RULES.bounce;
    const bounce = Math.round((fast + (slow - fast) * Math.exp(-Math.max(0, closing) / fades)) * 20) / 20;
    if (bounce === this.bounce) return;
    this.bounce = bounce;
    for (const shell of this.shells) shell.setRestitution(bounce);
  }

  /** Before the physics step. */
  tick(dt: number): void {
    if (this.state === 'off') return;
    if (this.state === 'loose') this.roll(dt);
    else this.follow(dt);
  }

  /** After the physics step. */
  afterStep(dt: number): void {
    const { given, givenSpin, change, velocity, spin } = this;
    this.blow = null;
    if (this.state === 'off') return;
    this.look();
    if (this.state === 'loose') {
      this.looseFor += dt;
      this.keepDown();
    }
    change.copy(velocity).sub(given);
    const deltaV = change.length();
    if (deltaV < NOTHING) return this.state === 'loose' ? this.settle(dt) : undefined;
    // a blow on a corner turns it more than it moves it
    const twisted = deltaV + Math.hypot(spin.x - givenSpin.x, spin.y - givenSpin.y, spin.z - givenSpin.z) * this.reach * 0.5;
    if (this.state === 'loose') {
      // `given` is what its wheels alone would have made of it: a bump on the ground counts as a blow as well
      if (deltaV > RULES.holds * 2) {
        this.damage += deltaV;
        this.blow = { change, deltaV, impulse: deltaV * this.shape.mass };
      }
      this.settle(dt);
      return;
    }
    this.blow = { change, deltaV, impulse: deltaV * this.shape.mass };
    if (twisted < RULES.holds) return;
    this.damage += deltaV;
    this.comeLoose();
    this.keepDown();
    for (const m of this.mates) m.comeLoose();
  }

  /** Hard shapes that wedge under each other throw light things high into the air. Real ones crumple instead, and stay near the ground. */
  private keepDown(): void {
    const { velocity, spin, rigid, at } = this;
    const { rise, high, spins } = RULES.flies;
    if (velocity.y > 0) {
      const under = this.ground.sample(at.x, at.z, at.y + 1);
      const up = under ? at.y - under.height - this.shape.centre.y : 0;
      const hill = under ? -(under.nx * velocity.x + under.nz * velocity.z) / under.ny : 0;
      const most = Math.min(rise + 0.15 * Math.hypot(velocity.x, velocity.z), Math.max(hill, Math.sqrt(2 * G * Math.max(0, high - up)))); // it may go up a hill
      if (velocity.y > most) rigid.setLinvel(velocity.setY(most), true);
    }
    if (spin.lengthSq() > spins * spins) rigid.setAngvel(spin.setLength(spins), true);
  }

  /** Off its path, and left to gravity, ground and guardrails. */
  comeLoose(): void {
    if (this.state !== 'guided' && this.state !== 'resting') return;
    const { rigid } = this;
    // whoever stands has his foot on the brake, unless the blow is so hard that it slips off
    this.braked = this.state === 'resting' || (this.given.lengthSq() < 1 && this.damage < RULES.driver.slips);
    this.state = 'loose';
    this.looseFor = this.quiet = this.steer = 0;
    rigid.setGravityScale(1, true);
    this.collide(COLLIDES.astray);
    for (const w of this.stands) w.lift = 0;
    if (!this.stands.length) {
      this.upright = 0;
      rigid.setAngularDamping(RULES.settles);
      this.topple();
    }
    this.onLoose?.();
    this.disturb();
  }

  /** Two wheels alone do not stand: it falls to the side to which it has been pushed, or else to its left. */
  private topple(): void {
    if (up.set(0, 1, 0).applyQuaternion(this.turn).y < TOPPLED) return; // it lies there already
    left.set(1, 0, 0).applyQuaternion(this.turn);
    this.falls = this.change.dot(left) < -0.1 ? 1 : -1; // turning about the axis that points ahead, more is to the right
    this.tip();
  }

  /** Whatever pushes it along may set it upright again, or keep it from falling. Then it falls anew, and if that was the wrong side, to the other one. */
  private balances(dt: number): boolean {
    if (up.set(0, 1, 0).applyQuaternion(this.turn).y < BALANCES) return false;
    this.upright += dt;
    if (this.upright > BALANCED) {
      this.upright = 0;
      this.tip();
      this.falls = -this.falls;
    }
    return true;
  }

  /** Pushes it over to the side to which it `falls`. */
  private tip(): void {
    ahead.set(0, 0, 1).applyQuaternion(this.turn);
    this.rigid.setAngvel(this.spin.addScaledVector(ahead, this.falls * RULES.topples), true);
  }

  /** What rests against it would hang in the air when it moves away. */
  private disturb(): void {
    const leaning: TrafficBody[] = [];
    for (let k = 0; k < this.rigid.numColliders(); k++) {
      this.physics.world.contactPairsWith(this.rigid.collider(k), (other) => {
        const who = other.parent()?.userData;
        if (who instanceof TrafficBody && who.state === 'resting') leaning.push(who);
      });
    }
    for (const body of leaning) body.comeLoose();
  }

  /** Nothing pulls at it any more. */
  private hold(state: 'guided' | 'resting'): void {
    const { rigid } = this;
    this.state = state;
    rigid.setEnabled(true);
    rigid.setAngularDamping(0);
    rigid.setGravityScale(0, true);
    rigid.resetForces(true);
    rigid.resetTorques(true);
    this.collide(state === 'guided' ? COLLIDES.guided : COLLIDES.resting);
    this.quiet = this.looseFor = 0;
  }

  private collide(groups: number): void {
    for (const shell of this.shells) shell.setCollisionGroups(groups);
    for (const box of this.boxes) box.setEnabled(groups === COLLIDES.astray);
  }

  private aim(at: Vector3, turn: Quaternion): void {
    const { y, z } = this.shape.centre;
    this.goalTurn.copy(turn);
    this.goal.set(0, y, z).applyQuaternion(turn).add(at);
  }

  private look(): void {
    const { rigid, physics } = this;
    this.at.copy(rigid.translation(here) as Vector3);
    this.at.x = physics.toMapX(this.at.x);
    this.at.z = physics.toMapZ(this.at.z);
    this.turn.copy(rigid.rotation(round) as Quaternion);
    this.velocity.copy(rigid.linvel(here) as Vector3);
    this.spin.copy(rigid.angvel(here) as Vector3);
  }

  /** Puts it where it belongs. */
  private jump(): void {
    const { rigid, physics, goal } = this;
    rigid.setTranslation({ x: physics.toLocalX(goal.x), y: goal.y, z: physics.toLocalZ(goal.z) }, true);
    rigid.setRotation(this.goalTurn, true);
    rigid.setLinvel(ZERO, true);
    rigid.setAngvel(ZERO, true);
    this.look();
  }

  /** The velocity that takes it to its place within this tick. */
  private follow(dt: number): void {
    const { rigid, given, givenSpin, goal, goalTurn } = this;
    aim.copy(goal);
    way.copy(goalTurn);
    if (this.back > 0) {
      this.back = Math.max(0, this.back - dt / this.backFor);
      const rest = smoothstep(0, 1, this.back);
      aim.addScaledVector(this.off, rest);
      way.multiply(bit.identity().slerp(this.offTurn, rest));
    }
    given.copy(aim).sub(this.at);
    if (given.lengthSq() > JUMP * JUMP) {
      this.jump();
      given.set(0, 0, 0);
      givenSpin.set(0, 0, 0);
      return;
    }
    given.divideScalar(dt);
    way.multiply(bit.copy(this.turn).invert());
    if (way.w < 0) way.set(-way.x, -way.y, -way.z, -way.w);
    const sine = Math.hypot(way.x, way.y, way.z);
    const angle = 2 * Math.atan2(sine, way.w);
    givenSpin.set(way.x, way.y, way.z).multiplyScalar(sine > 1e-9 ? angle / sine / dt : 0);
    rigid.setLinvel(given, true);
    rigid.setAngvel(givenSpin, true);
  }

  /** Simple wheels: a spring, a damper, and friction that stops the tyre as far as it can. */
  private roll(dt: number): void {
    const { rigid, at, turn, velocity, spin, given, givenSpin, shape } = this;
    const { springs, grip, damaged } = RULES;
    up.set(0, 1, 0).applyQuaternion(turn);
    force.set(0, 0, 0);
    torque.set(0, 0, 0);
    const brakes = this.pedal;
    const drag = this.damage > damaged.from ? Math.min(damaged.most, (this.damage - damaged.from) * damaged.perSpeed) : 0;
    const share = Math.max(brakes, drag);
    if (up.y > TOPPLED) {
      ahead.set(0, 0, 1).applyQuaternion(turn);
      left.set(1, 0, 0).applyQuaternion(turn);
      for (const w of this.stands) {
        // the point where this wheel stands when the springs are neither pressed nor stretched more than at rest
        arm.copy(left).multiplyScalar(w.x).addScaledVector(up, -shape.centre.y).addScaledVector(ahead, w.z);
        const [x, z] = [at.x + arm.x, at.z + arm.z];
        const under = this.ground.sample(x, z, at.y + arm.y + 1);
        w.down = false;
        if (!under) continue;
        normal.set(under.nx, under.ny, under.nz);
        const facing = normal.dot(up);
        if (facing < TOPPLED) continue;
        const lift = clamp((under.height - at.y - arm.y) * (under.ny / facing), -1, 0.5);
        w.lift = lift;
        speed.crossVectors(spin, arm).add(velocity);
        const pressing = -speed.dot(normal) / facing;
        const beyond = Math.max(0, lift - springs.travel);
        const load = w.load + w.spring * (lift + springs.stop * beyond) + w.damper * pressing * (beyond > 0 ? 2 : 1);
        if (load <= 0 || lift < -w.load / w.spring) continue;
        w.down = true;
        // along the road
        fore.copy(ahead);
        if (w.steers) fore.multiplyScalar(Math.cos(this.steer)).addScaledVector(left, Math.sin(this.steer));
        fore.addScaledVector(normal, -fore.dot(normal)).normalize();
        side.crossVectors(normal, fore);
        const surface = PHYSICS.surfaces[under.surface];
        const most = load * grip * surface.grip * lerp(1, surface.wet.grip, this.wetness.wet);
        // what gravity adds to the sliding in every tick is held against from the start, or it would creep down every slope
        const pull = (-G * dt) / BITES;
        const [vx, vy] = [speed.dot(fore) + pull * fore.y, speed.dot(side) + pull * side.y];
        const stop = (BITES * w.load) / G / dt;
        const held = most * share + load * (surface.rolling + RULES.rolling.loose);
        let fx = clamp(-vx * stop, -held, held);
        let fy = -vy * stop;
        const total = Math.hypot(fx, fy);
        if (total > most) {
          // a braked wheel that slides pulls straight against the sliding
          fx *= most / total;
          fy *= most / total;
        }
        push.copy(up).multiplyScalar(load).addScaledVector(fore, fx).addScaledVector(side, fy);
        force.add(push);
        torque.add(cross.crossVectors(arm, push));
      }
    } else for (const w of this.stands) w.down = false;
    rigid.resetForces(true);
    rigid.resetTorques(true);
    rigid.addForce(force, true);
    rigid.addTorque(torque, true);
    // what all this makes of its velocity if nothing touches it
    given.copy(velocity).addScaledVector(force, dt / shape.mass);
    given.y -= G * dt;
    givenSpin.copy(spin);
  }

  /** Holds it where it is once it has come to rest. */
  private settle(dt: number): void {
    const { speed: slow, turning, seconds } = RULES.rests;
    const still = this.velocity.lengthSq() < slow * slow && this.spin.lengthSq() < turning * turning;
    this.quiet = still ? this.quiet + dt : 0;
    if (!this.stands.length && this.balances(dt)) return;
    if (this.quiet < seconds || (!this.onWheels && this.leansOnSomebody())) return;
    for (const m of this.mates) if (m.state === 'loose' && m.quiet < seconds) return;
    this.rest();
    for (const m of this.mates) m.rest();
  }

  private rest(): void {
    if (this.state !== 'loose') return;
    this.goal.copy(this.at);
    this.goalTurn.copy(this.turn);
    this.back = 0;
    this.hold('resting');
  }

  /** It touches somebody who could drive away and leave it hanging in the air. */
  private leansOnSomebody(): boolean {
    let yes = false;
    for (let k = 0; k < this.rigid.numColliders(); k++) {
      this.physics.world.contactPairsWith(this.rigid.collider(k), (other) => {
        const body = other.parent();
        if (yes || !body?.isDynamic()) return;
        const mate = body.userData;
        if (mate instanceof TrafficBody && (mate.state !== 'loose' || this.mates.includes(mate) || mate.quiet >= RULES.rests.seconds)) return;
        this.physics.world.contactPair(this.rigid.collider(k), other, (m) => { yes ||= m.numContacts() > 0; });
      });
    }
    return yes;
  }

  dispose(): void {
    this.physics.world.removeRigidBody(this.rigid);
  }
}

const ZERO = { x: 0, y: 0, z: 0 };
const here = { x: 0, y: 0, z: 0 };
const round = { x: 0, y: 0, z: 0, w: 1 };
const aim = new Vector3();
const way = new Quaternion();
const bit = new Quaternion();
const up = new Vector3();
const ahead = new Vector3();
const left = new Vector3();
const arm = new Vector3();
const normal = new Vector3();
const speed = new Vector3();
const fore = new Vector3();
const side = new Vector3();
const push = new Vector3();
const cross = new Vector3();
const force = new Vector3();
const torque = new Vector3();
