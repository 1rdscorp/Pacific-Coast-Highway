/**
 * The fifth wheel: the plate on the tractor that carries the trailer, and the jaws that hold its kingpin.
 *
 * The trailer can turn freely about the kingpin and tip forwards and backwards on the plate. It cannot lean over without the
 * tractor, because it rests flat on the plate. Only when it leans so hard that one edge lifts off does it have a little play,
 * until the kingpin holds. That is how a trailer that tips over takes its tractor along.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';

export interface HitchNumbers {
  /** How hard plate and frames are to twist, N m per radian, and what stops that from swinging, N m s. */
  twist: number; damping: number;
  /** Half the width on which the trailer rests, metres. Once it has lifted off on one side it can lean over by `play` radians more. */
  halfPlate: number; play: number;
  /** Turning takes this many newton metres for every newton on the plate. */
  friction: number;
  /** How far the trailer can tip forwards and backwards, and turn to either side, radians. */
  pitch: number; jackknife: number;
}

/** Turns the frame of the joint so that its first axis points up, its second forwards and its third to the left. */
const FRAME = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
/** The three directions in which the kingpin cannot leave the plate. */
const HELD = 1 | 2 | 4;
/** After closing, the jaws draw the kingpin into its place this fast, m/s. */
const SEATS = 0.3;

/** What Rapier's joints can do but have no public functions for. The version of Rapier is pinned because of this. */
interface RawJoints {
  jointSetLimits(handle: number, axis: number, min: number, max: number): void;
  jointConfigureMotorModel(handle: number, axis: number, model: number): void;
  jointConfigureMotor(handle: number, axis: number, position: number, velocity: number, stiffness: number, damping: number): void;
  jointSetMotorMaxForce(handle: number, axis: number, most: number): void;
}

export class Hitch {
  private joint: RAPIER.ImpulseJoint | null = null;
  /** Where the kingpin was when the jaws closed, from its place in the plate, and how much of that is left, 0 to 1. */
  private readonly off = new Vector3();
  private left = 0;

  /** `plate` and `pin` are the places that belong together, from the centres of mass of tractor and trailer. `rests` is the load on the plate, N. */
  constructor(
    private readonly n: HitchNumbers, private readonly physics: PhysicsWorld,
    private readonly tractor: RAPIER.RigidBody, private readonly trailer: RAPIER.RigidBody,
    private readonly plate: Vector3, private readonly pin: Vector3, private readonly rests: number,
  ) {}

  get closed(): boolean {
    return this.joint !== null;
  }

  /** The kingpin seen from its place in the plate, in the tractor's directions, metres. */
  apart(out: Vector3): Vector3 {
    out.copy(this.pin).applyQuaternion(turn.copy(this.trailer.rotation())).add(this.trailer.translation() as Vector3).sub(this.tractor.translation() as Vector3);
    return out.applyQuaternion(turn.copy(this.tractor.rotation()).invert()).sub(this.plate);
  }

  /** How far the trailer is turned to the left of the tractor, radians. */
  get angle(): number {
    ahead.set(0, 0, 1).applyQuaternion(turn.copy(this.trailer.rotation())).applyQuaternion(turn.copy(this.tractor.rotation()).invert());
    return Math.atan2(ahead.x, ahead.z);
  }

  /** Closes the jaws. A kingpin that is not quite in its place is pulled there gently. */
  close(): void {
    if (this.joint) return;
    this.apart(this.off);
    this.left = this.off.length() > 0.002 ? 1 : 0;
    const at = place.copy(this.plate).addScaledVector(this.off, this.left);
    const joint = this.physics.world.createImpulseJoint(RAPIER.JointData.generic(at, this.pin, { x: 0, y: 1, z: 0 }, HELD), this.tractor, this.trailer, true);
    joint.setLocalFrame1(at, FRAME);
    joint.setLocalFrame2(this.pin, FRAME);
    this.joint = joint;

    const { n, rests } = this;
    const { AngX: yaw, AngY: roll, AngZ: pitch } = RAPIER.JointAxis;
    const raw = (joint as unknown as { rawSet: RawJoints }).rawSet;
    raw.jointSetLimits(joint.handle, yaw, -n.jackknife, n.jackknife);
    const loose = (rests * n.halfPlate) / n.twist + n.play; // the lean at which an edge lifts off, and the play after that
    raw.jointSetLimits(joint.handle, roll, -loose, loose);
    raw.jointSetLimits(joint.handle, pitch, -n.pitch, n.pitch);
    // a stiff spring against leaning, which gives way when an edge lifts off the plate; and a brake against turning
    for (const [axis, stiffness, damping, most] of [[roll, n.twist, n.damping, rests * n.halfPlate], [yaw, 0, rests * n.friction * 20, rests * n.friction]] as const) {
      raw.jointConfigureMotorModel(joint.handle, axis, RAPIER.MotorModel.ForceBased);
      raw.jointConfigureMotor(joint.handle, axis, 0, 0, stiffness, damping);
      raw.jointSetMotorMaxForce(joint.handle, axis, most);
    }
  }

  open(): void {
    if (this.joint) this.physics.world.removeImpulseJoint(this.joint, true);
    this.joint = null;
  }

  /** Once per tick. */
  tick(dt: number): void {
    if (!this.joint || this.left === 0) return;
    this.left = Math.max(0, this.left - (dt * SEATS) / this.off.length());
    this.joint.setAnchor1(place.copy(this.plate).addScaledVector(this.off, this.left));
  }
}

const turn = new Quaternion();
const ahead = new Vector3();
const place = new Vector3();
