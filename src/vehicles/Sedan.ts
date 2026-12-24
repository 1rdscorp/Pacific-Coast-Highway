/**
 * The mid-size sedan. This file puts the parts together and plays the driver's feet; how each part works is in parts/, and
 * every number is in config/physics.ts under `sedan`.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import type { DriveInput } from '../input/Input';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { Brakes } from './parts/Brakes';
import { Chassis } from './parts/Chassis';
import { Engine } from './parts/Engine';
import { Gearbox } from './parts/Gearbox';
import { StabilityControl } from './parts/StabilityControl';
import { Steering } from './parts/Steering';
import { Tyre } from './parts/Tyre';
import { CarModel, plainCar } from './CarModel';
import { whatIsWrong } from './checkCar';
import { FRONT, MIDDLE, REAR, shell, slipAngle, understeer, wheelSpecs } from './sedanSpec';
import { SmoothPose } from './SmoothPose';
import type { Dash, Handling, TyreContact, Vehicle, VehicleBody, VehicleCommand, VehicleContext, VehicleViews } from './Vehicle';

const CAR = PHYSICS.sedan;
const G = PHYSICS.world.gravity;
/**
 * The physics engine looks this far ahead for things that the bodywork is about to hit, metres. Without it a corner that swings
 * into a guardrail can be so deep inside after one tick that it comes out on the other side.
 */
const FORESIGHT = 0.2;
/** The car has stopped when its wheels turn slower than this, m/s. */
const STILL = 0.12;
/** After that its body may rock on its springs this fast, m/s. */
const ROCKING = 0.5;
/**
 * The brake lamps come on when the pedal is this far down, go out below the second number, and stay on for this many seconds at
 * least. Without that they would stutter when auto-drive brakes lightly.
 */
const BRAKE_LAMPS = { on: 0.05, off: 0.01, seconds: 0.4 };

export class Sedan implements Vehicle {
  readonly name = 'Dovemont Whimbrel';
  readonly object = new THREE.Group();
  readonly views: VehicleViews = {
    hood: mount(CAR.views.hood), driver: mount(CAR.views.driver),
    chaseTarget: mount(CAR.views.chase.aim), chaseDistance: CAR.views.chase.behind, chaseHeight: CAR.views.chase.above,
  };
  readonly handling: Handling;
  readonly bodies: readonly VehicleBody[];
  readonly dash: Dash = {
    selector: 'P', gear: 0, rpm: CAR.engine.idleRpm, redline: CAR.engine.redline, maxRpm: Math.ceil(CAR.engine.limitRpm / 1000 + 0.5) * 1000,
    lamps: { parkingBrake: false, abs: false, stability: false, stabilityOff: false },
  };
  readonly tyres: TyreContact[];
  speed = 0;
  wheelsDown = 0;
  upset = false;

  readonly chassis: Chassis;
  readonly engine: Engine;
  readonly gearbox: Gearbox;
  readonly brakes: Brakes;
  readonly stability: StabilityControl;
  readonly steering: Steering;
  private readonly body: RAPIER.RigidBody;
  private readonly pose = new SmoothPose();
  private readonly looks: CarModel;
  /** How far the pedals are down, 0 to 1. */
  private throttle = 0;
  private brake = 0;
  /** Stopped with the brake: it holds the car until the throttle is touched, so nobody has to keep the key down. */
  private holding = false;
  private standing = true;
  /** The brake has been let go since the car stopped. Pressing it again then means: go backwards. For how long it has been, seconds. */
  private released = true;
  private pressed = 0;
  private parking = false;
  private quiet = 0;
  /** Seconds for which the brake lamps stay lit. */
  private lampsLit = 0;

  constructor(private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext, model: THREE.Object3D) {
    this.object.name = 'sedan';
    ctx.scene.add(this.object);
    const { world } = physics;
    const { inertia, size } = CAR;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(true).setSoftCcdPrediction(FORESIGHT)
      .setAdditionalMassProperties(CAR.mass, { x: 0, y: 0, z: 0 }, { x: inertia.pitch, y: inertia.yaw, z: inertia.roll }, { x: 0, y: 0, z: 0, w: 1 }));
    const height = size.height - CAR.groundClearance;
    const middle = new THREE.Vector3(0, CAR.groundClearance + height / 2 - CAR.centerOfMassHeight, MIDDLE + CAR.bodyAhead);
    world.createCollider(RAPIER.ColliderDesc.convexHull(shell())!.setTranslation(middle.x, -CAR.centerOfMassHeight, middle.z)
      .setDensity(0).setFriction(CAR.bodyFriction).setCollisionGroups(COLLIDES.vehicle), this.body);
    this.body.recomputeMassPropertiesFromColliders(); // without this Rapier thinks the car weighs nothing

    const tyre = new Tyre(CAR.tires);
    this.chassis = new Chassis(physics, this.body, inertia, CAR.airDrag, wheelSpecs(tyre));
    this.engine = new Engine(CAR.engine);
    this.gearbox = new Gearbox(CAR.gearbox, this.engine, this.chassis.wheels.filter((w) => w.spec.driven));
    this.brakes = new Brakes(CAR.brakes, this.chassis, CAR.mass * G);
    this.stability = new StabilityControl(CAR.stability, this.chassis);
    this.steering = new Steering(CAR.steering, CAR.wheelbase, FRONT, CAR.track.front, understeer(tyre), CAR.tires);
    this.handling = { steerFor: (curvature, pull) => this.steering.handsFor(curvature, pull), rearAxle: REAR, rearSlip: slipAngle(tyre, 1 - CAR.weightOnFront) };
    this.bodies = [{ object: this.object, rigid: this.body, width: size.width, height, length: size.length, middle, restHeight: CAR.centerOfMassHeight }];
    // the model stands on y = 0, half way between its axles; the body turns about its centre of mass
    const sag = this.chassis.wheels.reduce((sum, { spec }) => sum + spec.weight / spec.tyreSpring / 4, 0);
    model.position.set(0, -CAR.centerOfMassHeight - sag, MIDDLE);
    this.object.add(model);
    this.looks = new CarModel(model, this.chassis.wheels, sag);
    this.tyres = this.chassis.wheels.map(() => ({
      touching: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: CAR.wheels.width, load: 0, speed: 0, slide: 0,
    }));
  }

  details(): string[] {
    const { chassis } = this;
    const aim = (v: number, plus: string, minus: string) => `${Math.abs(v / G).toFixed(2)} g ${v >= 0 ? plus : minus}`;
    const lines = [`${aim(chassis.accelerating, 'forward', 'braking')}  ${aim(chassis.cornering, 'left', 'right')}`, 'wheel         load  slip angle  spin   spring  on'];
    chassis.wheels.forEach((w, i) => {
      const cell = (text: string, width: number) => text.padStart(width);
      const angle = w.touching && Math.abs(w.vx) > 1 ? (Math.atan2(-w.vy, Math.abs(w.vx)) * 180) / Math.PI : 0;
      lines.push(`${['left front', 'right front', 'left rear', 'right rear'][i]!.padEnd(11)}${cell(`${Math.round(w.load / 4.448)} lb`, 8)}${cell(`${angle.toFixed(1)}°`, 9)}`
        + `${cell(`${(w.spinSlip * 100).toFixed(0)}%`, 9)}${cell(`${(w.lift * 39.37).toFixed(1)} in`, 9)}  ${w.load > 0 ? w.surface : 'air'}`);
    });
    return lines;
  }

  command(what: VehicleCommand): string | null {
    const { gearbox, stability } = this;
    if (what === 'stability') {
      stability.off = !stability.off;
      return stability.off ? 'Stability and traction control off' : 'Stability and traction control on';
    }
    if (what === 'automatic') {
      gearbox.manual = false;
      return null;
    }
    if (what === 'gearbox') {
      if (gearbox.manual && !gearbox.lent) gearbox.manual = false;
      else gearbox.byHand(true);
      return gearbox.manual ? 'Manual shifting: E up, Q down' : 'Automatic shifting';
    }
    if (gearbox.selector !== 'D') return 'E and Q change gears while you drive forward';
    const step = what === 'shiftUp' ? 1 : -1;
    const refused = gearbox.shift(step, this.speed);
    if (refused === 'no such gear') return step > 0 ? 'Already in the highest gear' : 'Already in the lowest gear';
    if (refused) return refused === 'too slow' ? 'Too slow for a higher gear' : 'Too fast for a lower gear';
    const wasAutomatic = !gearbox.manual;
    if (wasAutomatic || gearbox.lent) gearbox.byHand(false);
    return wasAutomatic ? 'Shifted by hand for now. T keeps it manual.' : null;
  }

  tick(dt: number, input: DriveInput): void {
    const { body, chassis, gearbox, engine, brakes, stability, steering } = this;
    const asked = input.throttle > 0.02 || input.brake > 0.02 || input.steer !== 0 || (input.handbrake && gearbox.selector !== 'P');
    if (body.isSleeping()) {
      if (!asked) return; // parked: leave it alone
      body.wakeUp();
    }
    this.looks.remember();
    chassis.feel(this.ctx.ground);
    this.choose(input, dt);
    // in reverse the brake key drives and the throttle key brakes; a light touch of the brake always brakes
    const reverse = gearbox.selector === 'R';
    const firm = input.brake > CAR.reversePedal;
    const go = reverse ? (firm ? input.brake : 0) : input.throttle;
    const stop = reverse ? Math.max(input.throttle, firm ? 0 : input.brake) : input.brake;
    if (input.analog) [this.throttle, this.brake] = [go, stop];
    else {
      const { pullAway, cruise, cruising, brake, release, reverse: most } = CAR.pedals;
      const goes = lerp(further(pullAway, this.throttle, dt), further(cruise, this.throttle, dt), clamp(Math.abs(chassis.forward) / Math.max(cruising, 0.1), 0, 1));
      this.throttle = press(this.throttle, stop > 0 ? 0 : reverse ? Math.min(go, most) : go, goes, release.throttle, dt);
      this.brake = press(this.brake, stop, further(brake, this.brake, dt), release.brake, dt);
    }
    const lit = this.holding || this.brake > (this.lampsLit > 0 ? BRAKE_LAMPS.off : BRAKE_LAMPS.on);
    this.lampsLit = lit ? BRAKE_LAMPS.seconds : Math.max(0, this.lampsLit - dt);
    steering.move(dt, input.steer, chassis, !!input.analog);

    const braking = this.brake > 0.02 || input.handbrake;
    const speed = Math.abs(chassis.forward);
    const governed = clamp(((reverse ? CAR.reverseTopSpeed : CAR.topSpeed) - speed) / 1.5, 0, 1);
    let grip = 0;
    for (const w of chassis.wheels) grip += (PHYSICS.surfaces[w.surface].grip * CAR.tires.grip.across) / chassis.wheels.length;
    stability.watch(dt, chassis.forward * steering.curvature(steering.angle, speed), grip, braking, this.throttle > 0.02);
    const parked = gearbox.selector === 'P' || this.holding;
    this.parking = input.handbrake;
    brakes.apply(dt, parked ? Math.max(this.brake, CAR.brakes.hold) : this.brake, input.handbrake || gearbox.selector === 'P', stability.help);
    const pedal = braking ? 0 : this.throttle * governed;
    engine.breathe(dt, pedal, stability.engine);
    gearbox.think(dt, chassis.forward, this.throttle, this.brake, chassis.slope, chassis.cornering, CAR.mass * (chassis.accelerating - G * this.pitch));
    chassis.advance((h) => {
      gearbox.turn(h, chassis);
      for (const w of chassis.wheels) if (!w.spec.driven) chassis.turnWheel(w, h, 0);
    });

    // once it stands still for good, let the physics engine forget about it
    this.quiet = parked && !asked && Math.hypot(speed, chassis.leftward, chassis.yawRate) < 0.003 ? this.quiet + dt : 0;
    if (this.quiet > 1) body.sleep();
  }

  /** How far the nose points up, as a rise per metre. */
  private get pitch(): number {
    return forward.set(0, 0, 1).applyQuaternion(turn.copy(this.body.rotation())).y;
  }

  /** The gear selector, worked with the pedals: throttle to go forward; brake to stop, and once more to go backwards. */
  private choose(input: DriveInput, dt: number): void {
    const { gearbox, chassis } = this;
    const go = input.throttle > 0.02;
    if (go) this.holding = false;
    const pace = Math.hypot(chassis.forward, chassis.leftward);
    // it stands once its wheels do, and goes on standing while the brakes hold it and only the body still rocks on its springs
    const held = this.holding || gearbox.selector === 'P';
    if (pace < ROCKING && chassis.wheels.every((w) => Math.abs(w.spin) * w.spec.radius < STILL)) this.standing = true;
    else if (pace > ROCKING || !held) this.standing = false;
    const firm = input.brake > CAR.reversePedal;
    this.released = this.standing && (this.released || !firm);
    this.pressed = firm && this.released ? this.pressed + dt : 0;
    if (!this.standing) return;
    if (go) gearbox.select('D');
    else if (input.handbrake) gearbox.select('P');
    else if (this.pressed > (input.analog || gearbox.selector === 'R' ? 0 : CAR.reverseKey)) gearbox.select('R');
    else if (this.brake > 0.05) this.holding = true;
    if (gearbox.selector === 'R' || gearbox.selector === 'P') this.holding = false; // parked, it needs no brake
  }

  afterStep(): void {
    const { body, chassis } = this;
    const at = body.translation();
    turn.copy(body.rotation());
    this.pose.record(this.physics.toMapX(at.x), at.y, this.physics.toMapZ(at.z), turn);
    const v = body.linvel();
    this.speed = forward.set(0, 0, 1).applyQuaternion(turn).dot(push.set(v.x, v.y, v.z));
    this.wheelsDown = chassis.wheelsDown;
    this.upset = up.set(0, 1, 0).applyQuaternion(turn).y < 0.4;
    this.showDash();
    chassis.wheels.forEach((w, i) => {
      const t = this.tyres[i]!;
      t.touching = w.load > 0;
      if (!t.touching) return;
      t.x = this.physics.toMapX(at.x + w.contact.x);
      t.y = at.y + w.contact.y;
      t.z = this.physics.toMapZ(at.z + w.contact.z);
      t.nx = w.normal.x; t.ny = w.normal.y; t.nz = w.normal.z;
      t.surface = w.surface;
      t.load = w.load;
      t.speed = Math.hypot(w.vx, w.vy);
      t.slide = w.slide;
    });
  }

  private showDash(): void {
    const { dash, gearbox, stability } = this;
    dash.selector = gearbox.selector === 'D' && gearbox.manual ? 'M' : gearbox.selector;
    dash.gear = gearbox.selector === 'D' ? gearbox.gear : 0;
    dash.rpm = this.engine.rpm;
    dash.lamps.parkingBrake = this.parking || gearbox.selector === 'P';
    dash.lamps.abs = this.brakes.active;
    dash.lamps.stability = stability.active;
    dash.lamps.stabilityOff = stability.off;
  }

  present(alpha: number): void {
    this.pose.show(this.object, alpha, this.ctx.origin);
    const tick = this.physics.dt;
    this.looks.pose((1 - alpha) * tick, tick, -this.steering.angle * CAR.steering.ratio);
    this.looks.light('brakelight', this.lampsLit > 0);
    this.looks.light('reverselight', this.gearbox.selector === 'R');
  }

  place(x: number, y: number, z: number, heading: number, speed = 0): void {
    const g = this.ctx.ground.sample(x, z, y + 1);
    // stand square on the slope, facing `heading`
    up.set(g?.nx ?? 0, g?.ny ?? 1, g?.nz ?? 0);
    forward.set(Math.sin(heading), 0, -Math.cos(heading));
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    turn.setFromRotationMatrix(basis.makeBasis(push.crossVectors(up, forward), up, forward));
    const height = CAR.centerOfMassHeight;
    const at = { x: this.physics.toLocalX(x + up.x * height), y: y + up.y * height, z: this.physics.toLocalZ(z + up.z * height) };
    const { body } = this;
    body.setEnabled(true); // Rapier switches a body off when something has gone very wrong
    body.setTranslation(at, true);
    body.setRotation(turn, true);
    body.setLinvel(push.copy(forward).multiplyScalar(speed), true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.resetForces(true);
    body.resetTorques(true);
    this.speed = speed;
    this.throttle = this.brake = this.quiet = this.lampsLit = this.pressed = 0;
    this.holding = this.upset = this.parking = this.standing = this.released = false; // a brake key still held down from before must not mean: go backwards
    this.chassis.reset(speed, g?.surface ?? 'asphalt');
    this.gearbox.reset(speed > 0 ? 'D' : 'P', speed);
    this.brakes.reset();
    this.stability.reset();
    this.steering.reset();
    this.showDash();
    this.pose.jump(this.physics.toMapX(at.x), at.y, this.physics.toMapZ(at.z), turn);
    this.present(1);
  }

  dispose(): void {
    this.ctx.scene.remove(this.object);
    this.physics.world.removeRigidBody(this.body);
  }
}

export async function createSedan(physics: PhysicsWorld, ctx: VehicleContext): Promise<Sedan> {
  const { size, groundClearance, bodyAhead, wheels, track, wheelbase } = CAR;
  const places = [1, -1].flatMap((end) => [1, -1].map((side) => ({ x: (side * (end > 0 ? track.front : track.rear)) / 2, z: (end * wheelbase) / 2, radius: wheels.radius })));
  const model = await ctx.models.get('sedan').catch(() => null); // if it cannot be read, ModelLibrary has told the player
  const wrong = model && whatIsWrong(model, size.length, places);
  if (wrong) ctx.models.complain(wrong);
  return new Sedan(physics, ctx, model ?? plainCar(size, groundClearance, bodyAhead, places));
}

/** From the way the settings give a place to the way the car needs it, from its centre of mass. */
function mount([left, up, ahead]: number[]): THREE.Vector3 {
  return new THREE.Vector3(left, up! - CAR.centerOfMassHeight, ahead! + MIDDLE);
}

/** Moves a pedal towards where a key wants it: down as far as `goes`, or back up, which takes `release` seconds from the floor. */
function press(now: number, wanted: number, goes: number, release: number, dt: number): number {
  return wanted > now ? Math.min(wanted, Math.max(now, goes)) : Math.max(wanted, now - dt / release);
}

/** Where a pedal is `dt` seconds later on its way down through a list of [seconds, how far down]. At the end of the list it stays. */
function further(way: readonly [number, number][], now: number, dt: number): number {
  const last = way.length - 1;
  if (last < 1) return way[0]![1];
  const down = (k: number) => way[k]![1] + k * 1e-4; // where the list lets it rest it creeps on, to know how long it has been there
  let k = 1;
  while (k < last && down(k) <= now) k++;
  const share = (now - down(k - 1)) / Math.max(down(k) - down(k - 1), 1e-6);
  const time = lerp(way[k - 1]![0], way[k]![0], share) + dt;
  while (k < last && time > way[k]![0]) k++;
  return lerp(down(k - 1), down(k), clamp((time - way[k - 1]![0]) / Math.max(way[k]![0] - way[k - 1]![0], 1e-6), 0, 1));
}

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const push = new THREE.Vector3();
const turn = new THREE.Quaternion();
const basis = new THREE.Matrix4();
