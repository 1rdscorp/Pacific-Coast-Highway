/**
 * Notices when the player's vehicle hits something, and says how hard: for the sound, and for whoever counts damage. Once per frame one reads `blows` and `scraping`, and at the end of the frame the game
 * calls `clear`.
 *
 * A body changes its speed because of the forces of its own wheels and of gravity, which are known, and because of whatever it touches. So everything
 * that the known forces do not explain is a blow. That holds for traffic, guardrails, rocks and trees alike, and nobody has to be asked. Tractor and
 * trailer pull at each other all the time: added up over both of them, that pull is nothing.
 */
import { Vector3 } from 'three';
import { PHYSICS } from '../config/physics';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';
import { TrafficBody } from './TrafficBody';

export type Struck = 'traffic' | 'barrier' | 'ground' | 'other';

/** One blow. A crash is often several of them: the first contact, the tail that swings round, the guardrail. */
export interface Crash {
  what: Struck;
  /** Who, if it was traffic. */
  other: TrafficBody | null;
  /** How fast the two came together where they touched, along the line of the blow, m/s. */
  closing: number;
  /** How much it has changed the speed of the body in which the driver sits, and of the other one, m/s. Injuries and airbags go by the first. */
  deltaV: number;
  otherDeltaV: number;
  /** Newton seconds, and the energy that went into bending metal, joules. */
  impulse: number;
  energy: number;
  /** Where, MAP coordinates, and which way the player was pushed, one metre long. */
  at: Vector3;
  push: Vector3;
}

const G = PHYSICS.world.gravity;
/** Contacts of so many ticks count as one blow: most of it comes in the first, and the rest within 25 ms, which nobody can hear apart. */
const TICKS = 3;
/** Weaker than this is no blow, newton seconds and m/s, but leaning on something. A heavy truck does not feel what throws a car aside: then it counts what the `other` one has felt. */
const LEAST = { impulse: 120, deltaV: 0.05, other: 0.25 };
/** Whatever lies on the ground or leans on something is pushed all the time. A blow is `times` as hard as the push has been lately, averaged over so many seconds. */
const STEADY = { times: 2, seconds: 0.2 };
/** What the known forces do not explain while nothing is touched: less than 1 N s in one tick for the truck, and nothing for the car. */
const NOISE = 5;
/** What is closer than this to the bodywork may have been what it hit, metres. */
const NEAR = 0.05;
/** Share of the closing speed with which the two fly apart again: that much of the energy is not lost. */
const BOUNCE = 0.1;
/** Right after a blow only one that is `times` as hard counts as another one, and that fades within about so many seconds: so what grinds along something is not a drum roll. */
const AGAIN = { times: 2, fades: 0.35 };

export class Crashes {
  /** All blows since the last frame. A blow is here 8 to 25 ms after the first touch. */
  readonly blows: Crash[] = [];
  /** How hard the bodywork is pressed against something, N, averaged since the last frame, how fast it slides along that, m/s, and what it is. */
  readonly scraping: { force: number; speed: number; what: Struck } = { force: 0, speed: 0, what: 'other' };

  /** How the player's bodies moved and turned before the physics step. */
  private readonly before = [new Vector3(), new Vector3()];
  private readonly turned = [new Vector3(), new Vector3()];
  private readonly blow = new Vector3();
  private readonly first = new Vector3();
  /** At right angles to the two surfaces, and how the player moved against the other one. */
  private readonly line = new Vector3();
  private readonly came = new Vector3();
  /** Which of the player's bodies touches it. */
  private with = 0;
  /** Ticks since the last frame, and what the push came to in them, N. */
  private counted = 0;
  private pushed = 0;
  private touched = false;
  /** How hard it has been pushed lately, newton seconds in a tick. */
  private steady = 0;
  private ticks = 0;
  private since = Infinity;
  private last = 0;
  private felt = 0;
  private closing = 0;
  private what: Struck = 'other';
  private other: TrafficBody | null = null;
  private otherFelt = 0;
  private readonly at = new Vector3();

  constructor(private readonly physics: PhysicsWorld) {}

  /** After `vehicle.tick`, just before the physics step. */
  beforeStep({ bodies }: Vehicle): void {
    bodies.forEach(({ rigid }, k) => {
      this.before[k]!.copy(rigid.linvel() as Vector3);
      this.turned[k]!.copy(rigid.angvel() as Vector3);
    });
  }

  /** After the physics step and after `afterStep` of the traffic. */
  afterStep({ joined: bodies, steel }: Vehicle, dt: number): void {
    impulse.set(0, 0, 0);
    let mass = 0;
    let own = 0;
    bodies.forEach(({ rigid }, k) => {
      if (!rigid.isEnabled() || rigid.isSleeping()) return;
      const m = rigid.mass();
      change.copy(rigid.linvel() as Vector3).sub(this.before[k]!);
      change.y += G * dt;
      change.addScaledVector(rigid.userForce() as Vector3, -dt / m);
      if (k === 0) own = change.length();
      impulse.addScaledVector(change, m);
      mass += m;
    });
    const hard = impulse.length();
    this.since += dt;
    const touches = hard > NOISE;
    const strikes = hard > (this.ticks ? LEAST.impulse : Math.max(LEAST.impulse, STEADY.times * this.steady));
    this.steady += (hard - this.steady) * Math.min(1, dt / STEADY.seconds);
    if (touches && (!this.touched || (strikes && this.ticks === 0))) this.meet(bodies, impulse);
    this.touched = touches;
    this.scrape(bodies, touches ? hard / dt : 0, steel);
    if (strikes) {
      this.blow.add(impulse);
      this.felt += own;
      this.otherFelt += this.other?.blow?.deltaV ?? 0;
      this.ticks++;
      if (this.ticks < TICKS) return;
    } else if (this.ticks === 0) return;
    this.report(mass);
  }

  /** Looks up what it is that the bodies touch, and how fast the two came together. */
  private meet(bodies: readonly VehicleBody[], push: Vector3): void {
    const { world } = this.physics;
    const { first, line, came, at } = this;
    this.what = 'other';
    this.other = null;
    first.copy(push).normalize();
    line.copy(first);
    came.copy(this.before[0]!);
    let best = 0;
    bodies.forEach(({ rigid }, b) => {
      for (let k = 0; k < rigid.numColliders(); k++) {
        const mine = rigid.collider(k);
        world.contactPairsWith(mine, (theirs) => {
          // many things are near, the road always is: it was the one from which the blow came
          const touch = mine.contactCollider(theirs, NEAR);
          if (!touch) return;
          const facing = Math.abs(first.dot(touch.normal1 as Vector3));
          if (facing <= best) return;
          best = facing;
          line.copy(touch.normal1 as Vector3).multiplyScalar(first.dot(touch.normal1 as Vector3) < 0 ? -1 : 1);
          at.set(this.physics.toMapX(touch.point1.x), touch.point1.y, this.physics.toMapZ(touch.point1.z));
          const who = theirs.parent()?.userData;
          this.other = who instanceof TrafficBody ? who : null;
          const groups = theirs.collisionGroups();
          this.with = b;
          this.what = this.other ? 'traffic' : groups === COLLIDES.barrier ? 'barrier' : groups === COLLIDES.ground ? 'ground' : 'other';
          // where they touch: a cab that falls over, or a tail that swings around, is much faster than the middle
          came.copy(touch.point1 as Vector3).sub(rigid.translation() as Vector3).cross(this.turned[b]!).negate().add(this.before[b]!);
          if (this.other) came.sub(this.other.movedAt(at, others));
        });
      }
    });
    this.closing = Math.max(0, -came.dot(line));
  }

  /** What is heard of leaning on something and sliding along it. */
  private scrape(bodies: readonly VehicleBody[], force: number, steel: Vehicle['steel']): void {
    const { scraping, line } = this;
    this.pushed += force || steel?.force || 0;
    scraping.force = this.pushed / ++this.counted;
    if (!force && steel?.force) { // the engine knows nothing of that: SkidPlates.ts
      scraping.what = 'ground';
      scraping.speed = steel.speed;
    }
    if (!force) return;
    scraping.what = this.what;
    change.copy(bodies[this.with]!.rigid.linvel() as Vector3);
    if (this.other) change.sub(this.other.velocity);
    scraping.speed = change.addScaledVector(line, -change.dot(line)).length();
  }

  /** The blows have been heard: call it at the end of every frame. */
  clear(): void {
    this.blows.length = this.counted = this.pushed = 0;
  }

  private report(mass: number): void {
    const hard = this.blow.length();
    const deltaV = this.felt;
    // no blow without speed: what has turned the two around has brought them together at least as fast as this, also when several places touched and one of them was looked at
    const together = this.other ? 1 / (1 / mass + 1 / this.other.shape.mass) : mass;
    const closing = Math.max(this.closing, hard / together / (1 + BOUNCE));
    const strong = hard / mass > LEAST.deltaV || this.otherFelt > LEAST.other;
    const echo = hard < this.last * AGAIN.times * Math.exp(-this.since / AGAIN.fades);
    if (strong && !echo) {
      this.since = 0;
      this.last = hard;
      this.blows.push({
        what: this.what, other: this.other, closing, deltaV, otherDeltaV: this.otherFelt, impulse: hard,
        energy: (hard * closing * (1 - BOUNCE)) / 2, at: this.at.clone(), push: this.blow.clone().normalize(),
      });
    }
    this.blow.set(0, 0, 0);
    this.ticks = this.felt = this.otherFelt = 0;
  }

  /** The vehicle is put down somewhere else. */
  jump(): void {
    this.blow.set(0, 0, 0);
    this.ticks = this.felt = this.otherFelt = this.last = this.steady = this.scraping.force = this.scraping.speed = 0;
    this.other = null;
    this.since = Infinity;
    this.clear();
  }
}

const impulse = new Vector3();
const change = new Vector3();
const others = new Vector3();
