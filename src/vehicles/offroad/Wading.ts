/**
 * What the water of a creek does to a 4x4 that drives through it. It pushes against nose and doors, from the side as well where it runs, and carries a part of the weight, the tail sooner than the nose: so the
 * tyres hold less the deeper it gets. Brakes and tyres stay wet for a while after that.
 *
 * It is asked for at three places along the floor, each of them for both sides. What the wheels push aside is Chassis.plough().
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { PHYSICS } from '../../config/physics';
import { clamp, M_TO_FT, MPS_TO_MPH } from '../../core/math';
import type { WaterHere } from '../../map/trail/Creeks';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { axles, type CarNumbers } from '../carSpec';
import type { Chassis } from '../parts/Chassis';
import { table } from '../parts/Engine';
import type { VehicleContext } from '../Vehicle';

const { wading: N, world: { gravity: G } } = PHYSICS;
/** Weight of a cubic metre of water. */
const WATER = 1000;
/** So much of its width, from its middle, lie the places to the left and right. */
const ASIDE = 0.35;
/** It is worth a word when its wheels are so deep in the water, as a share of what it can wade, and that is forgotten when it has been so shallow again for some seconds. */
const DEEP = 0.5;
const SHALLOW = 0.25;
const FORGETS = 20;
/** Whoever drives faster than this, m/s, through water as deep as that pushes a wave up over the hood. */
const SLOWLY = 2.3;

/** A place on the floor: from the centre of mass in the frame of the body, and the share of the weight that the water has to carry there, newtons. */
interface Place { at: Vector3; carries: number; depth: number }

export class Wading {
  /** Metres of water at the deepest wheel. */
  depth = 0;
  /** What is left of the force of the brakes, 0 to 1. */
  brakes = 1;
  /** The engine has breathed water and stands still. */
  drowned = false;
  private readonly places: readonly Place[];
  private readonly water = {} as WaterHere;
  /** Turned into the directions of the world. */
  private readonly levers: readonly Vector3[];
  private under = false;
  private warned = false;
  private shallow = 0;
  private readonly ahead = new Vector3();
  private readonly left = new Vector3();

  constructor(private readonly physics: PhysicsWorld, private readonly body: RAPIER.RigidBody, private readonly ctx: VehicleContext, private readonly n: CarNumbers, private readonly chassis: Chassis) {
    const { front, rear } = axles(n);
    const floor = n.groundClearance - n.centerOfMassHeight;
    const [nose, tail] = [n.weightOnFront * N.nose, 1 - n.weightOnFront];
    // a third of it in the middle, where it weighs on both axles as it shall
    const middle = (nose * front - tail * rear) / (nose + tail);
    const rows: readonly (readonly [number, number])[] = [[front, (2 / 3) * nose], [middle, (nose + tail) / 3], [-rear, (2 / 3) * tail]];
    this.places = rows.flatMap(([z, share]) => [1, -1].map((side) => ({
      at: new Vector3(side * ASIDE * n.size.width, floor, z), carries: (share * n.mass * G * n.offroad!.floats) / 2, depth: 0,
    })));
    this.levers = this.places.map(() => new Vector3());
  }

  dry(): void {
    this.depth = this.shallow = 0;
    this.brakes = 1;
    this.drowned = this.under = this.warned = false;
    this.chassis.soaked = 0;
  }

  /** Once per tick, before the small steps: how deep the water is at every place. */
  tick(dt: number): void {
    const { body, physics, ctx, places, levers, water, n, chassis } = this;
    const at = body.translation();
    turn.copy(body.rotation());
    this.under = false;
    let deepest = 0;
    let here = false;
    for (let k = 0; k < places.length; k++) {
      const place = places[k]!;
      const lever = levers[k]!.copy(place.at).applyQuaternion(turn);
      // one question for both sides: across such a narrow creek the water is level
      if (k % 2 === 0) here = ctx.ground.creek(physics.toMapX(at.x + lever.x), physics.toMapZ(at.z + lever.z), water) !== null;
      place.depth = here ? Math.max(0, water.level - (at.y + lever.y) + n.groundClearance) : 0;
      this.under ||= here;
      deepest = Math.max(deepest, place.depth);
    }
    this.soak(dt);
    this.depth = 0;
    for (const w of chassis.wheels) this.depth = Math.max(this.depth, w.depth / 1000);
    this.tell(dt, deepest);
  }

  /** In every small step: the water lifts it and holds it back. */
  push(): void {
    if (!this.under) return;
    const { chassis, places, levers, water, n, ahead, left } = this;
    ahead.set(0, 0, 1).applyQuaternion(turn.copy(this.body.rotation()));
    left.set(1, 0, 0).applyQuaternion(turn);
    const { width, length } = n.size;
    for (let k = 0; k < places.length; k++) {
      const { carries, depth } = places[k]!;
      const wet = depth - n.groundClearance;
      if (depth <= 0) continue;
      const lever = levers[k]!;
      const over = chassis.speedAt(lever);
      const east = over.x - water.speed * water.tx, south = over.z - water.speed * water.tz; // over the water, which runs itself
      const forth = east * ahead.x + over.y * ahead.y + south * ahead.z, aside = east * left.x + over.y * left.y + south * left.z;
      force.set(0, carries * table(N.lifts, depth), 0);
      if (wet > 0) {
        // the face that goes ahead pushes the water, the one behind it runs in its wake
        const faces = k < 2 ? forth > 0 : k >= 4 && forth < 0;
        if (faces) force.addScaledVector(ahead, -0.5 * WATER * N.drag.ahead * ((width - 2 * n.wheels.width) / 2) * wet * forth * Math.abs(forth));
        force.addScaledVector(left, -0.5 * WATER * N.drag.aside * (length / 6) * wet * aside * Math.abs(aside));
      }
      chassis.pull(force, lever);
    }
  }

  /** Brakes and tyres take up water, and lose it again on the way. */
  private soak(dt: number): void {
    const { chassis } = this;
    const pace = Math.abs(chassis.forward);
    let hubs = false;
    let wet = false;
    for (const w of chassis.wheels) {
      hubs ||= w.depth / 1000 > w.spec.radius;
      wet ||= w.depth > N.wets;
    }
    const change = hubs ? -((1 - N.brakes) / N.soaks) * dt : pace > 1 ? ((1 - N.brakes) / N.dries) * dt : 0;
    this.brakes = clamp(this.brakes + change, N.brakes, 1);
    chassis.soaked = wet ? 1 : Math.max(0, chassis.soaked - (pace * dt) / N.drips);
  }

  /** `up` is the depth at the deepest place of the floor, as if the vehicle stood level on its springs. Where the nose dives that is more than the creek is deep, and the driver is told of the creek. */
  private tell(dt: number, up: number): void {
    const { ctx, n, depth } = this;
    const { wades } = n.offroad!;
    this.shallow = depth < SHALLOW * wades ? this.shallow + dt : 0;
    if (this.shallow > FORGETS) this.warned = false;
    if (up > wades && !this.drowned) {
      this.drowned = this.warned = true;
      ctx.say?.('Water has got into the engine. {reset} gets you out.');
    } else if (!this.warned && depth > DEEP * wades) {
      this.warned = true;
      ctx.say?.(`Deep water: ${Math.round(wades * M_TO_FT * 12)} in is the most it can take. Keep below ${Math.round(SLOWLY * MPS_TO_MPH)} mph.`);
    }
  }
}

const turn = new Quaternion();
const force = new Vector3();
