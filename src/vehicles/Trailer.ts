/** The 53 ft van trailer: a box on two axles, whose front end lies on the tractor or stands on its own legs. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { CarModel } from './CarModel';
import { FORESIGHT, moveTo } from './common';
import { Chassis } from './parts/Chassis';
import { SmoothPose } from './SmoothPose';
import { wheelBoxes } from './boxes';
import { trailerParts } from './truckShape';
import { kingpin, trailerShells, trailerWheels, type LoadName } from './truckSpec';
import type { VehicleBody, VehicleContext } from './Vehicle';

const VAN = PHYSICS.trailer;
const PLATE_HEIGHT = PHYSICS.truck.fifthWheel.height;
/**
 * Extra rounds in which the physics engine works out what tractor, trailer, hitch and guardrail do to one another. Without them, 27
 * tonnes of trailer now and then push the light tractor through a rail.
 */
export const EXTRA_ROUNDS = 10;
/** One foot of the legs, metres. */
const FOOT = { width: 0.25, height: 0.06, length: 0.3 };

export class Trailer {
  readonly object = new THREE.Group();
  readonly rigid: RAPIER.RigidBody;
  readonly chassis: Chassis;
  readonly body: VehicleBody;
  readonly pose = new SmoothPose();
  /** Of the kingpin at the height of the plate, from the centre of mass. */
  readonly pin: THREE.Vector3;
  readonly looks: CarModel;
  /** How far the legs reach down, metres from the floor of the van to the soles of their feet. */
  legs = VAN.legs.raised;
  private readonly feet: RAPIER.Collider[];
  private readonly shownLegs: THREE.Object3D | null;
  private readonly legsAt: number;
  /** How far the tyres are squashed. The whole model is drawn that much lower, but its feet have to stand on the ground, metres. */
  private readonly sag: number;

  constructor(private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext, readonly load: LoadName, model: THREE.Object3D) {
    const { mass, inertia, centerOfMassHeight } = VAN.loads[load];
    this.object.name = 'trailer';
    ctx.scene.add(this.object);
    this.pin = kingpin(load);
    const { world } = physics;
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(true).setSoftCcdPrediction(FORESIGHT).setAdditionalSolverIterations(EXTRA_ROUNDS)
      .setAdditionalMassProperties(mass, { x: 0, y: 0, z: 0 }, { x: inertia.pitch, y: inertia.yaw, z: inertia.roll }, { x: 0, y: 0, z: 0, w: 1 }));
    for (const shell of trailerShells()) {
      world.createCollider(RAPIER.ColliderDesc.convexHull(shell)!.setTranslation(0, -centerOfMassHeight, this.pin.z)
        .setDensity(0).setFriction(VAN.bodyFriction).setCollisionGroups(COLLIDES.vehicle), this.rigid);
    }
    this.feet = [1, -1].map(() => world.createCollider(RAPIER.ColliderDesc.cuboid(FOOT.width / 2, FOOT.height / 2, FOOT.length / 2)
      .setDensity(0).setFriction(0.8).setCollisionGroups(COLLIDES.vehicle), this.rigid));
    this.rigid.recomputeMassPropertiesFromColliders();
    this.stand(VAN.legs.raised);
    this.chassis = new Chassis(physics, this.rigid, inertia, VAN.airDrag, trailerWheels(load));
    this.chassis.held = true;
    // the model stands on y = 0 under its kingpin; the body turns about its centre of mass
    const { weight, tyreSpring } = this.chassis.wheels[0]!.spec;
    const sag = (this.sag = weight / tyreSpring);
    model.position.set(0, -centerOfMassHeight - sag, this.pin.z);
    this.object.add(model);
    this.looks = new CarModel(model, this.chassis.wheels, sag);
    this.shownLegs = model.getObjectByName('landing_gear') ?? null;
    if (this.shownLegs) model.attach(this.shownLegs); // down is down, whatever they hang on in the model
    this.legsAt = this.shownLegs?.position.y ?? 0;
    const { size } = VAN;
    const height = size.height - VAN.floor;
    const middle = new THREE.Vector3(0, VAN.floor + height / 2 - centerOfMassHeight, this.pin.z + VAN.kingpin - size.length / 2);
    this.body = {
      object: this.object, rigid: this.rigid, width: size.width, height, length: size.length, middle, restHeight: centerOfMassHeight,
      parts: trailerParts(load), wheels: wheelBoxes(this.chassis.wheels), lamps: this.looks.lamps,
    };
  }

  /** Lets the legs reach down so far below the floor, metres. They are only solid while they are down. */
  stand(legs: number): void {
    this.legs = legs;
    this.feet.forEach((foot, i) => {
      foot.setEnabled(legs > VAN.legs.raised);
      const { x, y, z } = this.foot(i === 0 ? 1 : -1);
      foot.setTranslationWrtParent({ x, y: y - legs + FOOT.height / 2, z });
    });
  }

  /** Where a leg starts at the floor, from the centre of mass. */
  private foot(side: 1 | -1): THREE.Vector3 {
    return new THREE.Vector3(side * VAN.legs.aside, VAN.floor - VAN.loads[this.load].centerOfMassHeight, this.pin.z - VAN.legs.behind);
  }

  /** How far the legs have to come down to reach the ground where the trailer is now, metres. */
  reach(): number {
    const at = this.rigid.translation();
    turn.copy(this.rigid.rotation());
    let far = 0;
    for (const side of [1, -1] as const) {
      p.copy(this.foot(side)).applyQuaternion(turn).add(at as THREE.Vector3);
      far = Math.max(far, p.y - this.ctx.ground.height(this.physics.toMapX(p.x), this.physics.toMapZ(p.z), p.y));
    }
    return clamp(far, VAN.legs.raised + 0.05, VAN.legs.longest);
  }

  /** Puts it behind a plate at `at` (map coordinates), its axles where the road was `behind` metres before that. */
  place(at: THREE.Vector3, behind: (metres: number) => { x: number; y: number; z: number }, speed: number): void {
    const { physics, rigid, pin } = this;
    const tail = behind(VAN.wheelbase);
    const under = this.ctx.ground.sample(tail.x, tail.z, tail.y + 1);
    // the floor is as high above the road at the axles as the plate is above the road in front, and leans like the road does there
    ahead.set(at.x - tail.x, at.y - PLATE_HEIGHT - tail.y, at.z - tail.z).normalize();
    left.crossVectors(up.set(under?.nx ?? 0, under?.ny ?? 1, under?.nz ?? 0), ahead).normalize();
    up.crossVectors(ahead, left);
    turn.setFromRotationMatrix(basis.makeBasis(left, up, ahead));
    p.copy(pin).applyQuaternion(turn);
    const to = { x: physics.toLocalX(at.x - p.x), y: at.y - p.y, z: physics.toLocalZ(at.z - p.z) };
    moveTo(rigid, to, turn, p.copy(ahead).multiplyScalar(speed));
    this.stand(VAN.legs.raised);
    for (const w of this.chassis.wheels) w.carry(w.spec.weight); // they may have let their air go while it lay on its side
    this.chassis.reset(speed, under?.surface ?? 'asphalt');
    this.pose.jump(physics.toMapX(to.x), to.y, physics.toMapZ(to.z), turn);
  }

  /** After each physics step. */
  record(): void {
    const at = this.rigid.translation();
    this.pose.record(this.physics.toMapX(at.x), at.y, this.physics.toMapZ(at.z), turn.copy(this.rigid.rotation()));
  }

  /** Moves the visible model to `alpha` (0..1) of the way between the last two ticks. */
  present(alpha: number): void {
    const tick = this.physics.dt;
    this.pose.show(this.object, alpha, this.ctx.origin);
    this.looks.pose((1 - alpha) * tick, tick, 0);
    if (this.shownLegs) this.shownLegs.position.y = this.legsAt - Math.max(0, this.legs - VAN.legs.raised - this.sag);
  }

  dispose(): void {
    this.looks.dispose();
    this.ctx.scene.remove(this.object);
    this.physics.world.removeRigidBody(this.rigid);
  }
}

const p = new THREE.Vector3();
const up = new THREE.Vector3();
const left = new THREE.Vector3();
const ahead = new THREE.Vector3();
const turn = new THREE.Quaternion();
const basis = new THREE.Matrix4();
