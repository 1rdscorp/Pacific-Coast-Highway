/**
 * A car with four wheels. This file puts the parts together; how each part works is in parts/, and every number is in config/physics.ts. Which cars there are, and what is
 * different about them, stands in Sedan.ts and Supercar.ts.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GAUGES } from '../config/gauges';
import { PHYSICS } from '../config/physics';
import { WIPERS } from '../config/wipers';
import { clamp } from '../core/math';
import type { DriveInput } from '../input/Input';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { Brakes } from './parts/Brakes';
import { Chassis } from './parts/Chassis';
import { Engine } from './parts/Engine';
import { Feet } from './parts/Feet';
import { Gearbox } from './parts/Gearbox';
import { StabilityControl } from './parts/StabilityControl';
import { Steering } from './parts/Steering';
import { SteeringFeel } from './parts/SteeringFeel';
import { Vitals } from './parts/Vitals';
import type { CabGlass } from './CabGlass';
import { CarModel, plainCar, WHEEL_NAMES } from './CarModel';
import { axles, shell, slipAngle, tyresOf, understeer, wheelsOf, wheelSpecs, type CarNumbers, type Hull } from './carSpec';
import type { ModelPlan } from './checkModel';
import { Cockpit } from './Cockpit';
import { FORESIGHT, moveSelector, putDown, refusal, showSwitches, standsOn, touchDown } from './common';
import { HandNoises } from './HandNoises';
import { putTogether } from './putTogether';
import { SmoothPose } from './SmoothPose';
import { allDark, allOff } from './Vehicle';
import type { Dash, EngineNote, Handling, MirrorView, Noise, Outlook, Outside, TyreContact, Vehicle, VehicleBody, VehicleCommand, VehicleContext, VehicleViews } from './Vehicle';
import { WaterAdvice } from './WaterAdvice';

const G = PHYSICS.world.gravity;
/**
 * The brake lamps come on when the pedal is this far down, go out below the second number, and stay on for this many seconds at
 * least. Without that they would stutter when auto-drive brakes lightly.
 */
const BRAKE_LAMPS = { on: 0.05, off: 0.01, seconds: 0.4 };

/** What makes one car another than the next. */
export interface CarKind {
  /** Its file in the model library, and what it is called in the scene. */
  id: 'sedan' | 'supercar';
  name: string;
  numbers: CarNumbers;
  hull: Hull;
  gauges: keyof typeof GAUGES;
  engine: 'sedan' | 'supercar';
}

export class Car implements Vehicle {
  readonly name: string;
  readonly engineName: CarKind['engine'];
  readonly object = new THREE.Group();
  readonly views: VehicleViews;
  readonly handling: Handling;
  readonly bodies: readonly VehicleBody[];
  readonly outside: Outside = allOff();
  readonly engineNote: EngineNote;
  readonly noises: { what: Noise; strength: number }[] = [];
  private readonly hands = new HandNoises(this.noises);
  readonly dash: Dash;
  readonly tyres: TyreContact[];
  readonly tail: number;
  readonly room: number;
  readonly steeringLock: number;
  readonly hint = null;
  speed = 0;
  wheelsDown = 0;
  upset = false;

  readonly cockpit: Cockpit | null;
  readonly chassis: Chassis;
  readonly engine: Engine;
  readonly gearbox: Gearbox;
  readonly brakes: Brakes;
  readonly stability: StabilityControl;
  readonly steering: Steering;
  readonly rim: SteeringFeel;
  readonly feet: Feet;
  readonly vitals: Vitals;
  private readonly body: RAPIER.RigidBody;
  private readonly pose = new SmoothPose();
  private readonly looks: CarModel;
  private readonly advice: WaterAdvice;
  private parking = false;
  private quiet = 0;
  /** Seconds for which the brake lamps stay lit. */
  private lampsLit = 0;

  readonly n: CarNumbers;

  constructor(private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext, model: THREE.Object3D, readonly kind: CarKind) {
    const CAR = (this.n = kind.numbers);
    const { front: FRONT, rear: REAR, middle: MIDDLE } = axles(CAR);
    const { views, engine } = CAR;
    /** From the way the settings give a place to the way the car needs it, from its centre of mass. */
    const mount = ([left, up, ahead]: number[]): THREE.Vector3 => new THREE.Vector3(left, up! - CAR.centerOfMassHeight, ahead! + MIDDLE);
    /** The settings say how far a mirror looks away from the car. `side` is 1 on the left and -1 on the right. */
    const mirror = (name: keyof typeof views.mirrors, side: 1 | -1): MirrorView => {
      const { at, out, ...rest } = views.mirrors[name];
      return { ...rest, at: mount(at), left: side * out };
    };
    this.name = kind.name;
    this.engineName = kind.engine;
    this.views = {
      hood: mount(views.hood), driver: mount(views.driver), back: { ...views.back, at: mount(views.back.at) },
      chaseTarget: mount(views.chase.aim), chaseDistance: views.chase.behind, chaseHeight: views.chase.above,
      mirrors: { inside: mirror('inside', 1), left: mirror('left', 1), right: mirror('right', -1) },
    };
    this.engineNote = { rpm: engine.idleRpm, load: 0, brake: 0, boost: 0, cut: false };
    this.dash = {
      selector: 'P', gear: 0, rpm: engine.idleRpm, redline: engine.redline, maxRpm: Math.ceil(engine.limitRpm / 1000 + 0.5) * 1000,
      lamps: allDark(),
      fuel: 0, coolant: 0, odometer: 0,
    };
    this.tail = this.room = CAR.size.length / 2 - CAR.bodyAhead - MIDDLE;
    this.steeringLock = CAR.steering.maxAngle * CAR.steering.ratio;
    this.vitals = new Vitals(CAR.vitals);
    this.object.name = kind.id;
    ctx.scene.add(this.object);
    const { world } = physics;
    const { inertia, size } = CAR;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(true).setSoftCcdPrediction(FORESIGHT)
      .setAdditionalMassProperties(CAR.mass, { x: 0, y: 0, z: 0 }, { x: inertia.pitch, y: inertia.yaw, z: inertia.roll }, { x: 0, y: 0, z: 0, w: 1 }));
    const height = size.height - CAR.groundClearance;
    const middle = new THREE.Vector3(0, CAR.groundClearance + height / 2 - CAR.centerOfMassHeight, MIDDLE + CAR.bodyAhead);
    world.createCollider(RAPIER.ColliderDesc.convexHull(shell(CAR, kind.hull))!.setTranslation(middle.x, -CAR.centerOfMassHeight, middle.z)
      .setDensity(0).setFriction(CAR.bodyFriction).setCollisionGroups(COLLIDES.vehicle), this.body);
    this.body.recomputeMassPropertiesFromColliders(); // without this Rapier thinks the car weighs nothing

    const tyres = tyresOf(CAR);
    this.chassis = new Chassis(physics, this.body, inertia, CAR.airDrag, wheelSpecs(CAR, tyres));
    this.advice = new WaterAdvice(this.chassis.wheels, (message) => ctx.say?.(message));
    this.engine = new Engine(CAR.engine);
    this.gearbox = new Gearbox(CAR.gearbox, this.engine, this.chassis.wheels.filter((w) => w.spec.driven));
    this.brakes = new Brakes(CAR.brakes, this.chassis, CAR.mass * G);
    this.stability = new StabilityControl(CAR.stability, this.chassis);
    this.feet = new Feet(CAR, this.gearbox, this.chassis);
    this.rim = new SteeringFeel(CAR.rim, this.chassis.wheels.slice(0, 2), CAR.steering.ratio, { rpm: () => this.engine.rpm, abs: () => this.brakes.active });
    this.steering = new Steering(CAR.steering, CAR.wheelbase, FRONT, CAR.track.front, understeer(CAR, tyres), CAR.tires);
    this.handling = {
      steerFor: (curvature, pull) => this.steering.handsFor(curvature, pull), rearAxle: REAR, nose: MIDDLE + CAR.bodyAhead + CAR.size.length / 2, tail: this.tail, half: CAR.size.width / 2,
      sharpest: Math.tan(CAR.steering.maxAngle) / CAR.wheelbase, steers: CAR.steering.wheelRate / CAR.wheelbase, pulls: CAR.pulls, towed: () => null,
      rearSlip: slipAngle(CAR, tyres.rear, 1 - CAR.weightOnFront), wide: () => 0, manner: PHYSICS.autopilot,
    };
    this.bodies = [{ object: this.object, rigid: this.body, width: size.width, height, length: size.length, middle, restHeight: CAR.centerOfMassHeight }];
    // the model stands on y = 0, half way between its axles; the body turns about its centre of mass
    const sag = this.chassis.wheels.reduce((sum, { spec }) => sum + spec.weight / spec.tyreSpring / 4, 0);
    model.position.set(0, -CAR.centerOfMassHeight - sag, MIDDLE);
    this.object.add(model);
    this.looks = new CarModel(model, this.chassis.wheels, sag, WHEEL_NAMES, { eyes: CAR.views.driver, wipers: WIPERS.car });
    this.bodies[0]!.lamps = this.looks.lamps;
    this.cockpit = Cockpit.find(model, GAUGES[kind.gauges]);
    this.tyres = this.chassis.wheels.map((_, k) => ({
      touching: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: wheelsOf(CAR, k < 2).width, load: 0, speed: 0, slide: 0,
    }));
  }

  get joined(): readonly VehicleBody[] {
    return this.bodies;
  }

  get rolling(): readonly TyreContact[] {
    return this.tyres;
  }

  get steeringWheel(): number {
    return -this.steering.angle * this.n.steering.ratio;
  }

  get glass(): CabGlass | null {
    return this.looks.glass;
  }

  details(): string[] {
    const { chassis } = this;
    const aim = (v: number, plus: string, minus: string) => `${Math.abs(v / G).toFixed(2)} g ${v >= 0 ? plus : minus}`;
    const lines = [`${aim(chassis.accelerating, 'forward', 'braking')}  ${aim(chassis.cornering, 'left', 'right')}`, 'wheel         load  slip angle  spin   spring  on'];
    chassis.wheels.forEach((w, i) => {
      const cell = (text: string, width: number) => text.padStart(width);
      const angle = w.touching && Math.abs(w.vx) > 1 ? (Math.atan2(-w.vy, Math.abs(w.vx)) * 180) / Math.PI : 0;
      lines.push(`${['left front', 'right front', 'left rear', 'right rear'][i]!.padEnd(11)}${cell(`${Math.round(w.load / 4.448)} lb`, 8)}${cell(`${angle.toFixed(1)}°`, 9)}`
        + `${cell(`${(w.spinSlip * 100).toFixed(0)}%`, 9)}${cell(`${(w.lift * 39.37).toFixed(1)} in`, 9)}  ${standsOn(w)}`);
    });
    return lines;
  }

  command(what: VehicleCommand): string | null {
    const { gearbox, stability, feet } = this;
    if (what === 'stability') {
      stability.off = !stability.off;
      return stability.off ? 'Stability and traction control off' : 'Stability and traction control on';
    }
    if (what === 'automatic') {
      gearbox.manual = false;
      feet.handsOff();
      return null;
    }
    if (what === 'gearbox') {
      if (gearbox.manual && !gearbox.lent) gearbox.manual = false;
      else gearbox.byHand(true);
      return gearbox.manual ? 'Manual shifting: {shiftUp} up, {shiftDown} down' : 'Automatic shifting';
    }
    if (what === 'engineBrake' || what === 'trailer' || what === 'antiLock') return 'Only the truck has that';
    const step = what === 'shiftUp' ? 1 : -1;
    const moved = moveSelector(step, gearbox, this.speed, feet);
    if (moved) return moved;
    const refused = gearbox.shift(step, this.speed);
    if (refused) return refusal(refused, step);
    const wasAutomatic = !gearbox.manual;
    if (wasAutomatic || gearbox.lent) gearbox.byHand(false);
    return wasAutomatic ? 'Shifted by hand for now. {gearbox} keeps it manual.' : null;
  }

  tick(dt: number, input: DriveInput): void {
    const { body, chassis, gearbox, engine, brakes, stability, steering, feet, n: CAR } = this;
    this.vitals.tick(dt, engine, this.speed);
    this.hands.tick(gearbox.selector, false, input.handbrake);
    const asked = input.throttle > 0.02 || input.brake > 0.02 || input.steer !== 0 || (input.handbrake && gearbox.selector !== 'P');
    if (body.isSleeping()) {
      if (!asked) return; // parked: leave it alone
      body.wakeUp();
    }
    this.looks.remember();
    chassis.feel(this.ctx.ground, this.ctx.wetness);
    feet.move(dt, input);
    const reverse = gearbox.selector === 'R';
    const lit = feet.holding || feet.brake > (this.lampsLit > 0 ? BRAKE_LAMPS.off : BRAKE_LAMPS.on);
    this.lampsLit = lit ? BRAKE_LAMPS.seconds : Math.max(0, this.lampsLit - dt);
    steering.move(dt, input, chassis);

    const braking = feet.brake > 0.02 || input.handbrake;
    const speed = Math.abs(chassis.forward);
    const governed = clamp(((reverse ? CAR.reverseTopSpeed : CAR.topSpeed) - speed) / 1.5, 0, 1);
    let grip = 0;
    for (const w of chassis.wheels) grip += (PHYSICS.surfaces[w.surface].grip * w.water.grip * CAR.tires.grip.across) / chassis.wheels.length;
    stability.watch(dt, chassis.forward * steering.curvature(steering.angle, speed), grip, braking, feet.throttle > 0.02);
    const parked = gearbox.selector === 'P' || feet.holding;
    this.parking = input.handbrake;
    brakes.apply(dt, parked ? Math.max(feet.brake, CAR.brakes.hold) : feet.brake, input.handbrake || gearbox.selector === 'P', stability.help);
    const pedal = braking ? 0 : feet.throttle * governed;
    engine.breathe(dt, pedal, stability.engine);
    gearbox.think(dt, chassis.forward, feet.throttle, feet.brake, chassis.slope, chassis.cornering, CAR.mass * (chassis.accelerating - G * this.pitch));
    chassis.advance((h) => {
      gearbox.turn(h, chassis);
      for (const w of chassis.wheels) if (!w.spec.driven) chassis.turnWheel(w, h, 0);
    });
    this.rim.tick();
    this.advice.tick(dt, input.steering !== 'auto');

    // once it stands still for good, let the physics engine forget about it
    this.quiet = parked && !asked && Math.hypot(speed, chassis.leftward, chassis.yawRate) < 0.003 ? this.quiet + dt : 0;
    if (this.quiet > 1) body.sleep();
  }

  disturb(): void {
    this.quiet = 0;
    if (this.body.isSleeping()) this.body.wakeUp();
  }

  /** How far the nose points up, as a rise per metre. */
  private get pitch(): number {
    return forward.set(0, 0, 1).applyQuaternion(turn.copy(this.body.rotation())).y;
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
    chassis.wheels.forEach((w, i) => touchDown(this.tyres[i]!, w, at, this.physics));
  }

  private showDash(): void {
    const { dash, gearbox, stability, vitals } = this;
    dash.selector = gearbox.selector === 'D' && gearbox.manual ? 'M' : gearbox.selector;
    dash.gear = gearbox.selector === 'D' ? gearbox.gear : 0;
    dash.rpm = this.engine.rpm;
    this.engineNote.rpm = this.engine.rpm;
    this.engineNote.load = this.engine.load;
    this.engineNote.cut = this.engine.limited;
    dash.fuel = vitals.fuel;
    dash.coolant = vitals.coolant;
    dash.odometer = vitals.odometer;
    showSwitches(this);
    dash.lamps.parkingBrake = this.parking || gearbox.selector === 'P';
    dash.lamps.abs = this.brakes.active;
    dash.lamps.stability = stability.active;
    dash.lamps.stabilityOff = stability.off;
  }

  present(alpha: number): void {
    this.pose.show(this.object, alpha, this.ctx.origin);
    const tick = this.physics.dt;
    this.looks.pose((1 - alpha) * tick, tick, this.steeringWheel);
    Object.assign(this.looks.lamps, { brake: this.lampsLit > 0, reverse: this.gearbox.selector === 'R' });
  }

  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void {
    this.looks.seenFrom(camera, from);
  }

  place(x: number, y: number, z: number, heading: number, speed = 0): void {
    const { body, physics } = this;
    const g = putDown(body, physics, this.ctx.ground, { x, y, z, heading, speed }, this.n.centerOfMassHeight);
    this.speed = speed;
    this.quiet = this.lampsLit = 0;
    this.upset = this.parking = false;
    this.feet.reset();
    this.chassis.reset(speed, g?.surface ?? 'asphalt');
    this.gearbox.reset(speed > 0 ? 'D' : 'P', speed);
    this.hands.put(this.gearbox.selector);
    this.brakes.reset();
    this.stability.reset();
    this.steering.reset();
    this.rim.rest();
    this.showDash();
    const at = body.translation();
    this.pose.jump(physics.toMapX(at.x), at.y, physics.toMapZ(at.z), turn.copy(body.rotation()));
    this.present(1);
  }

  dispose(): void {
    this.cockpit?.dispose();
    this.looks.dispose();
    this.ctx.scene.remove(this.object);
    this.physics.world.removeRigidBody(this.body);
  }
}

/** What the model of such a car has to fit. */
export function carPlan({ id, numbers: n }: CarKind): ModelPlan {
  const { size, track, wheelbase } = n;
  return {
    what: id === 'sedan' ? 'car' : id, length: size.length, wheels: WHEEL_NAMES,
    places: [1, -1].flatMap((end) => [1, -1].map((side) => ({ x: (side * (end > 0 ? track.front : track.rear)) / 2, z: (end * wheelbase) / 2, radius: wheelsOf(n, end > 0).radius }))),
    origin: 'on the ground, half way between the axles and between left and right', settings: `wheelbase and track under ${id}`, eyes: n.views.driver,
  };
}

export function createCar(physics: PhysicsWorld, ctx: VehicleContext, kind: CarKind): Promise<Car> {
  const [plan, { size, groundClearance, bodyAhead }] = [carPlan(kind), kind.numbers];
  return putTogether(physics, ctx, { [kind.id]: plan }, ([model]) => new Car(physics, ctx, model ?? plainCar(size, groundClearance, bodyAhead, plan.places), kind));
}

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const push = new THREE.Vector3();
const turn = new THREE.Quaternion();
