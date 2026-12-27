/**
 * A vehicle of the traffic with whatever hangs on it, as solid bodies: a car is one, a tractor with its trailer two. Making one takes a third of a millisecond, so they are used again and again.
 *
 * On its path the trailer is guided by itself, and the hitch is open: closed, its stiff springs would throw the pair off the path. It closes in the moment in which either of them is hit.
 */
import { Quaternion, Vector3 } from 'three';
import type { Wetness } from '../conditions/Wetness';
import { PHYSICS } from '../config/physics';
import { TRAFFIC_MODELS, type TrafficModelId } from '../config/trafficModels';
import type { Ground } from '../map/Ground';
import { Hitch } from '../vehicles/parts/Hitch';
import { SmoothPose } from '../vehicles/SmoothPose';
import type { Outline } from './obstacle';
import type { PhysicsWorld } from './PhysicsWorld';
import { TrafficBody } from './TrafficBody';
import { trafficShape } from './trafficShapes';

/** Two bodies that hold on to each other need more solver rounds, as the player's truck does. */
const EXTRA_ROUNDS = 10;

export class SolidVehicle {
  /** The vehicle, and its trailer if it has one. */
  readonly bodies: readonly TrafficBody[];
  /** The boxes around them. */
  readonly outlines: readonly Outline[];
  private readonly poses: readonly SmoothPose[];
  private readonly hitch: Hitch | null = null;
  /** Called when a blow has thrown it off its path. */
  onLoose: (() => void) | null = null;

  constructor(physics: PhysicsWorld, ground: Pick<Ground, 'sample'>, wetness: Wetness, readonly id: TrafficModelId, readonly tows: TrafficModelId | null) {
    const make = (kind: TrafficModelId, pulls: TrafficModelId | null) => new TrafficBody(physics, ground, trafficShape(kind, pulls), wetness);
    const front = make(id, tows);
    front.onLoose = () => this.comeLoose();
    this.bodies = tows ? [front, make(tows, null)] : [front];
    this.poses = this.bodies.map(() => new SmoothPose());
    this.outlines = this.bodies.map(({ rigid, shape: { centre } }, k) => {
      const { width, height, length, ahead } = TRAFFIC_MODELS[k ? tows! : id];
      return { rigid, width, height, length, middle: { x: 0, y: height / 2 - centre.y, z: ahead - length / 2 - centre.z } };
    });
    const trailer = this.bodies[1];
    if (!tows || !trailer) return;
    front.mates.push(trailer);
    trailer.mates.push(front);
    const place = (kind: TrafficModelId, { shape: { centre } }: TrafficBody) => {
      const { y, z } = TRAFFIC_MODELS[kind].hitch!;
      return new Vector3(0, y - centre.y, z - centre.z);
    };
    const rests = trailer.shape.mass * PHYSICS.traffic.vehicles[tows].front * PHYSICS.world.gravity;
    this.hitch = new Hitch(id === 'semi' ? PHYSICS.trailer.hitch : PHYSICS.traffic.ball, physics, front.rigid, trailer.rigid, place(id, front), place(tows, trailer), rests);
    for (const { rigid } of this.bodies) rigid.setAdditionalSolverIterations(EXTRA_ROUNDS);
  }

  get off(): boolean { return this.bodies[0]!.state === 'off'; }
  /** It has come to rest off its path. */
  get resting(): boolean { return this.bodies[0]!.state === 'resting'; }
  /** The sum of the blows that it has taken off its path, m/s. */
  get damage(): number { return Math.max(...this.bodies.map((b) => b.damage)); }
  /** Its place is a place. */
  get sound(): boolean { return this.bodies.every(({ at }) => Number.isFinite(at.x + at.y + at.z)); }
  get drivable(): boolean { return this.bodies.every((b) => b.drivable); }

  private comeLoose(): void {
    this.hitch?.close();
    this.onLoose?.();
  }

  /** Puts body number `k` on its path: MAP coordinates of the origin of its model. */
  place(k: number, at: Vector3, turn: Quaternion): void {
    this.hitch?.open();
    const body = this.bodies[k]!;
    body.place(at, turn);
    this.poses[k]!.jump(body.at.x, body.at.y, body.at.z, body.turn);
  }

  /** The same for one whose driver has it under control again. */
  regain(k: number, at: Vector3, turn: Quaternion): void {
    this.hitch?.open();
    this.bodies[k]!.regain(at, turn, PHYSICS.traffic.goesOn.back);
  }

  /** Solid again, as a wreck where it was before it was switched off. */
  lie(): void {
    for (const body of this.bodies) body.lie();
  }

  switchOff(): void {
    for (const body of this.bodies) body.switchOff();
    this.hitch?.open();
  }

  /** Before the physics step, after `guide` of the bodies that are guided. */
  tick(dt: number): void {
    for (const body of this.bodies) body.tick(dt);
    this.hitch?.tick(dt);
  }

  /** After it. */
  afterStep(dt: number): void {
    for (const body of this.bodies) body.afterStep(dt);
    for (let k = 0; k < this.poses.length; k++) {
      const { at, turn } = this.bodies[k]!;
      this.poses[k]!.record(at.x, at.y, at.z, turn);
    }
    if (this.resting) this.hitch?.open(); // both are held where they are
  }

  /** Where the origin of the model of body number `k` was `alpha` of the way between the last two ticks, MAP coordinates. */
  show(k: number, alpha: number, at: Vector3, turn: Quaternion): void {
    const { y, z } = this.bodies[k]!.shape.centre;
    this.poses[k]!.between(alpha, at, turn);
    at.sub(centre.set(0, y, z).applyQuaternion(turn));
  }

  dispose(): void {
    this.hitch?.open();
    for (const body of this.bodies) body.dispose();
  }
}

const centre = new Vector3();
