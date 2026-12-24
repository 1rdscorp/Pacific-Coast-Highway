/**
 * The Stage 1 stand-in car, built on Rapier's ready-made ray-cast wheels: each wheel is a ray that
 * feels for the ground and pushes the body up like a spring. All its numbers are in config/physics.ts.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, damp } from '../core/math';
import type { DriveInput } from '../input/Input';
import type { Surface } from '../map/types';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { SmoothPose } from './SmoothPose';
import { easeSteering, fullLock, TEST_CAR_HANDLING } from './steering';
import type { Vehicle, VehicleBody, VehicleContext, VehicleViews } from './Vehicle';

const CAR = PHYSICS.testCar;
const WHEELS = [
  { node: 'wheel_fl', x: CAR.halfTrack, z: CAR.axleFront, front: true },
  { node: 'wheel_fr', x: -CAR.halfTrack, z: CAR.axleFront, front: true },
  { node: 'wheel_rl', x: CAR.halfTrack, z: -CAR.axleRear, front: false },
  { node: 'wheel_rr', x: -CAR.halfTrack, z: -CAR.axleRear, front: false },
];

class TestCar implements Vehicle {
  readonly name = 'Test car';
  readonly object = new THREE.Group();
  readonly views: VehicleViews = {
    hood: new THREE.Vector3(0, 0.74, 1.05), driver: new THREE.Vector3(0.38, 0.6, 0.1),
    chaseTarget: new THREE.Vector3(0, 0.6, 0.2), chaseDistance: 6.8, chaseHeight: 1.6,
  };
  readonly handling = TEST_CAR_HANDLING;
  readonly bodies: readonly VehicleBody[] = [{ object: this.object, width: CAR.size.width, length: CAR.size.length, restHeight: CAR.centreOfMassHeight }];
  speed = 0;
  gear: 'P' | 'R' | 'D' = 'P';
  wheelsDown = 0;
  upset = false;

  private readonly body: RAPIER.RigidBody;
  private readonly car: RAPIER.DynamicRayCastVehicleController;
  private readonly pose = new SmoothPose();
  /** One for each wheel, at its middle. They are moved and turned; the model's own objects never are. */
  private readonly hubs: (THREE.Object3D | undefined)[];
  private readonly surface: Surface[] = WHEELS.map(() => 'asphalt');
  /** Steering position, -1 full left to +1 full right, and how far the pedals are down, 0..1. */
  private steer = 0;
  private throttle = 0;
  private brake = 0;
  private stoppedOnBrake = 0;
  private ticks = 0;
  /** Height of the suspension mounts above the centre of mass, so the car rests at its design height. */
  private readonly mountHeight: number;

  constructor(model: THREE.Object3D, private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext) {
    model.position.y = -CAR.centreOfMassHeight; // the model stands on y = 0, the body turns about its centre of mass
    this.object.add(model);
    this.object.name = 'test car';
    this.object.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
      // with only the faces away from the sun, light falls through the open wheel arches into the car's own shadow
      if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) m.shadowSide = THREE.DoubleSide;
    });
    this.hubs = WHEELS.map((w) => {
      const wheel = model.getObjectByName(w.node);
      return wheel && hubFor(wheel, model);
    });
    ctx.scene.add(this.object);

    const { world } = physics;
    const { pitch, yaw, roll } = CAR.inertia;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setAdditionalMassProperties(CAR.mass, { x: 0, y: 0, z: 0 }, { x: pitch, y: yaw, z: roll }, { x: 0, y: 0, z: 0, w: 1 }));
    const height = CAR.size.height - CAR.groundClearance;
    world.createCollider(RAPIER.ColliderDesc.cuboid(CAR.size.width / 2, height / 2, CAR.size.length / 2)
      .setTranslation(0, CAR.groundClearance + height / 2 - CAR.centreOfMassHeight, 0)
      .setDensity(0).setFriction(CAR.bodyFriction).setCollisionGroups(COLLIDES.vehicle), this.body);
    this.body.recomputeMassPropertiesFromColliders(); // without this Rapier thinks the car weighs nothing

    const { rest, travel, rideFrequency, bumpDamping, reboundDamping, maxForce } = CAR.suspension;
    const w = 2 * Math.PI * rideFrequency;
    const sag = PHYSICS.world.gravity / (w * w);
    this.mountHeight = CAR.wheelRadius + rest - sag - CAR.centreOfMassHeight;
    this.car = world.createVehicleController(this.body);
    this.car.indexUpAxis = 1;
    this.car.setIndexForwardAxis = 2;
    WHEELS.forEach((q, i) => {
      // stiffness follows each wheel's share of the weight, so front and rear sink equally
      const share = (q.front ? CAR.axleRear : CAR.axleFront) / (CAR.axleFront + CAR.axleRear) / 2;
      this.car.addWheel({ x: q.x, y: this.mountHeight, z: q.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, CAR.wheelRadius);
      this.car.setWheelSuspensionStiffness(i, w * w * share);
      this.car.setWheelSuspensionCompression(i, 2 * bumpDamping * w * share);
      this.car.setWheelSuspensionRelaxation(i, 2 * reboundDamping * w * share);
      this.car.setWheelMaxSuspensionTravel(i, travel);
      this.car.setWheelMaxSuspensionForce(i, maxForce);
    });
  }

  tick(dt: number, input: DriveInput): void {
    const { body, car } = this;
    if (body.isSleeping()) {
      if (!input.throttle && !input.steer && input.brake <= CAR.reversePedal) return; // parked: leave it alone
      body.wakeUp();
    }
    this.chooseGear(dt, input);
    // in reverse a firm brake key drives backwards and the throttle key brakes; a light brake always brakes
    const reverse = this.gear === 'R';
    const firm = input.brake > CAR.reversePedal;
    this.throttle = press(this.throttle, reverse ? (firm ? input.brake : 0) : input.throttle, CAR.throttleTime, dt);
    this.brake = press(this.brake, reverse ? Math.max(input.throttle, firm ? 0 : input.brake) : input.brake, CAR.brakeTime, dt);
    const drive = this.brake > 0 || this.gear === 'P' ? 0 : this.throttle * this.engineForce(reverse);
    const brake = Math.abs(this.speed) < CAR.autoHoldSpeed && drive === 0 ? 1 : this.brake;
    this.steer = easeSteering(this.steer, input.steer, this.speed, dt);
    const angle = -this.steer * fullLock(this.speed); // Rapier turns left for positive angles

    let load = 0;
    for (let i = 0; i < 4; i++) load += car.wheelSuspensionForce(i) ?? 0;
    for (let i = 0; i < 4; i++) {
      const { front } = WHEELS[i]!;
      const grip = PHYSICS.surfaces[this.surface[i]!].grip * CAR.sideGrip;
      const weight = car.wheelSuspensionForce(i) ?? 0;
      const share = load > 0 ? weight / load : 0.25;
      const most = grip * weight;
      let stop = brake * CAR.brakeForce * share;
      if (input.handbrake && !front) stop = Math.max(stop, CAR.handbrakeForce / 2);
      car.setWheelFrictionSlip(i, grip);
      car.setWheelEngineForce(i, input.handbrake ? 0 : clamp(drive * share, -most, most));
      car.setWheelBrake(i, Math.min(stop, most) * dt); // Rapier wants an impulse per tick here, not a force
      car.setWheelSteering(i, front ? angle : 0);
    }
    car.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, COLLIDES.wheels);
    this.dragAndLean(dt, drive === 0);
    this.feelSurface();
  }

  /** Automatic gearbox: the brake at a standstill selects reverse, the throttle selects drive. */
  private chooseGear(dt: number, input: DriveInput): void {
    const still = Math.abs(this.speed) < 0.5;
    this.stoppedOnBrake = still && input.brake > CAR.reversePedal ? this.stoppedOnBrake + dt : 0;
    if (input.throttle > 0.02 && (still || this.gear === 'P')) this.gear = 'D';
    else if (still && input.handbrake) this.gear = 'P';
    else if (this.stoppedOnBrake > CAR.reverseDelay) this.gear = 'R';
  }

  private engineForce(reverse: boolean): number {
    const v = Math.abs(this.speed);
    if (v > (reverse ? CAR.maxReverseSpeed : CAR.topSpeed)) return 0;
    const force = Math.min(CAR.maxDriveForce, CAR.enginePower / Math.max(v, 1));
    return reverse ? -force * CAR.reversePower : force;
  }

  /** Looks up what one wheel is standing on. Taking turns, each wheel is checked 30 times a second. */
  private feelSurface(): void {
    const i = this.ticks++ % 4;
    this.car.wheelHardPoint(i, scratch);
    const g = this.ctx.ground.sample(this.physics.toMapX(scratch.x), this.physics.toMapZ(scratch.z), scratch.y);
    this.surface[i] = g?.surface ?? 'asphalt';
  }

  /** Air, tyres and a closed throttle slow the car down, and the body leans out of bends. */
  private dragAndLean(dt: number, coasting: boolean): void {
    const { body, car } = this;
    let rolling = 0;
    let side = 0;
    for (let i = 0; i < 4; i++) {
      rolling += PHYSICS.surfaces[this.surface[i]!].rolling * (car.wheelSuspensionForce(i) ?? 0);
      side += car.wheelSideImpulse(i) ?? 0;
    }
    const v = this.speed;
    const engine = coasting && this.wheelsDown > 0 ? CAR.engineBraking : 0;
    const slowing = Math.min((CAR.airDrag * v * v + rolling + engine) * dt, CAR.mass * Math.abs(v));
    forward.set(0, 0, 1).applyQuaternion(body.rotation(turn));
    body.applyImpulse(push.copy(forward).multiplyScalar(-Math.sign(v) * slowing), false);
    // the ready-made wheels push sideways almost at the centre of mass, which hides the lean; put it back
    const lean = -side * CAR.centreOfMassHeight * (CAR.bodyRoll - CAR.wheelRoll);
    body.applyTorqueImpulse(push.copy(forward).multiplyScalar(lean), false);
  }

  afterStep(): void {
    const { body } = this;
    body.translation(scratch);
    body.rotation(turn);
    this.pose.record(this.physics.toMapX(scratch.x), scratch.y, this.physics.toMapZ(scratch.z), turn);
    this.speed = forward.set(0, 0, 1).applyQuaternion(turn).dot(push.copy(body.linvel(scratch)));
    this.wheelsDown = 0;
    for (let i = 0; i < 4; i++) if (this.car.wheelIsInContact(i)) this.wheelsDown++;
    this.upset = up.set(0, 1, 0).applyQuaternion(turn).y < 0.4;
  }

  present(alpha: number, dt: number): void {
    this.pose.show(this.object, alpha, this.ctx.origin);
    const settle = dt > 0 ? damp(0.02, dt) : 0; // hides the jump when a wheel leaves or finds the ground
    for (let i = 0; i < 4; i++) {
      const hub = this.hubs[i];
      if (!hub) continue;
      const y = CAR.centreOfMassHeight + this.mountHeight - (this.car.wheelSuspensionLength(i) ?? CAR.suspension.rest);
      hub.position.y += (y - hub.position.y) * settle;
      hub.rotation.set(this.car.wheelRotation(i) ?? 0, this.car.wheelSteering(i) ?? 0, 0);
    }
  }

  place(x: number, y: number, z: number, heading: number, speed = 0): void {
    const g = this.ctx.ground.sample(x, z, y + 1);
    // stand square on the slope, facing `heading`
    up.set(g?.nx ?? 0, g?.ny ?? 1, g?.nz ?? 0);
    forward.set(Math.sin(heading), 0, -Math.cos(heading));
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    turn.setFromRotationMatrix(basis.makeBasis(push.crossVectors(up, forward), up, forward));
    const height = CAR.centreOfMassHeight;
    const at = { x: this.physics.toLocalX(x + up.x * height), y: y + up.y * height, z: this.physics.toLocalZ(z + up.z * height) };
    this.body.setTranslation(at, true);
    this.body.setRotation(turn, true);
    this.body.setLinvel(push.copy(forward).multiplyScalar(speed), true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.speed = speed;
    this.steer = this.throttle = this.brake = 0;
    this.stoppedOnBrake = 0;
    this.gear = speed > 0 ? 'D' : 'P';
    this.upset = false;
    this.surface.fill(g?.surface ?? 'asphalt');
    this.pose.jump(this.physics.toMapX(at.x), at.y, this.physics.toMapZ(at.z), turn);
    this.present(1, 0);
  }

  dispose(): void {
    this.ctx.scene.remove(this.object);
    this.physics.world.removeVehicleController(this.car);
    this.physics.world.removeRigidBody(this.body);
  }
}

/**
 * Puts a hub in the middle of a wheel, whatever the wheel hangs under in the model and whichever way round it was made.
 * The middle is the wheel's own origin, unless that is clearly somewhere else, such as on the ground under the car.
 */
function hubFor(wheel: THREE.Object3D, model: THREE.Object3D): THREE.Object3D {
  const hub = new THREE.Group();
  hub.rotation.order = 'YXZ'; // steer first, then roll
  model.add(hub);
  model.updateWorldMatrix(true, true);
  const middle = new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3());
  wheel.getWorldPosition(hub.position);
  if (hub.position.distanceTo(middle) > 0.1) hub.position.copy(middle);
  model.worldToLocal(hub.position);
  hub.updateWorldMatrix(true, false);
  hub.attach(wheel);
  shadowOfLargestPart(wheel);
  return hub;
}

/** The tyre's shadow hides the rim's and the hub's, and every part that casts one is drawn again for each shadow map. */
function shadowOfLargestPart(wheel: THREE.Object3D): void {
  const size = (m: THREE.Mesh) => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere!.radius;
  };
  const parts: THREE.Mesh[] = [];
  wheel.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
  parts.sort((a, b) => size(b) - size(a)).slice(1).forEach((m) => { m.castShadow = false; });
}

/** Moves a pedal towards where the driver wants it. */
function press(now: number, wanted: number, seconds: number, dt: number): number {
  return wanted > now ? Math.min(wanted, now + dt / seconds) : Math.max(wanted, now - (3 * dt) / seconds);
}

const scratch = { x: 0, y: 0, z: 0 };
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const push = new THREE.Vector3();
const turn = new THREE.Quaternion();
const basis = new THREE.Matrix4();

export async function createTestCar(physics: PhysicsWorld, ctx: VehicleContext): Promise<Vehicle> {
  const model = await ctx.models.get('test-car').catch(() => plainCar()); // ModelLibrary has told the player
  return new TestCar(model, physics, ctx);
}

/** A grey box on wheels, for when the model cannot be read. */
function plainCar(): THREE.Group {
  const { size, groundClearance, wheelRadius } = CAR;
  const g = new THREE.Group();
  const height = size.height - groundClearance;
  const body = new THREE.Mesh(new THREE.BoxGeometry(size.width, height, size.length), new THREE.MeshStandardMaterial({ color: 0x9aa3a8 }));
  body.position.y = groundClearance + height / 2;
  g.add(body);
  for (const w of WHEELS) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.22, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x202224 }));
    wheel.name = w.node;
    wheel.position.set(w.x * 1.18, wheelRadius, w.z);
    g.add(wheel);
  }
  return g;
}
