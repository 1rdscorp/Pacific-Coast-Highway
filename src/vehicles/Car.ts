/**
 * A car with four wheels. This file puts the parts together; how each part works is in parts/, and every number is in config/physics.ts. Which cars there are, and what is
 * different about them, stands in Sedan.ts and Supercar.ts.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GAUGES, type GaugeSet } from '../config/gauges';
import { PHYSICS } from '../config/physics';
import { WIPERS } from '../config/wipers';
import { clamp, MPS_TO_MPH } from '../core/math';
import type { DriveInput } from '../input/Input';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { Brakes } from './parts/Brakes';
import { Chassis } from './parts/Chassis';
import { Driveline } from './parts/Driveline';
import { Engine } from './parts/Engine';
import { Feet } from './parts/Feet';
import { Gearbox } from './parts/Gearbox';
import { StabilityControl } from './parts/StabilityControl';
import { Steering } from './parts/Steering';
import { SteeringFeel } from './parts/SteeringFeel';
import { Vitals } from './parts/Vitals';
import { into, wheelBoxes } from './boxes';
import type { CabGlass } from './CabGlass';
import type { CarId } from './carIds';
import { CarModel, plainCar, WHEEL_NAMES } from './CarModel';
import { axles, shell, slipAngle, tyresOf, understeer, wheelsOf, wheelSpecs, type CarNumbers, type Hull } from './carSpec';
import type { ModelPlan } from './checkModel';
import { Cockpit } from './Cockpit';
import { FORESIGHT, moveSelector, moveTo, putDown, refusal, showSwitches, type Span, standsOn, touchDown } from './common';
import { HandNoises } from './HandNoises';
import { FourByFour } from './offroad/FourByFour';
import type { SkidPlates } from './offroad/SkidPlates';
import type { SolidPart } from './offroad/solidParts';
import { putTogether } from './putTogether';
import { SmoothPose } from './SmoothPose';
import { allDark, allOff, kindOf } from './Vehicle';
import { isOffroad, type Box, type Dash, type Drive, type DrivenEngine, type EngineNote, type Handling, type MirrorView, type Noise, type Outlook, type Outside, type TyreContact, type Vehicle, type VehicleBody, type VehicleCommand, type VehicleContext, type VehicleViews } from './Vehicle';
import { WaterAdvice } from './WaterAdvice';

const G = PHYSICS.world.gravity;
/** Put back where it has stood before it comes down from so high, metres: its tires need not find the very same place. */
const LIFTED = 0.03;
/**
 * The brake lamps come on when the pedal is this far down, go out below the second number, and stay on for this many seconds at
 * least. Without that they would stutter when auto-drive brakes lightly.
 */
const BRAKE_LAMPS = { on: 0.05, off: 0.01, seconds: 0.4 };
/** Slower than this a parked car stands still for good after one second, m/s and rad/s together. */
const STILL = 0.003;
/**
 * A 4x4 that lies on its side or roof lies still when it has been slower than this for so many seconds, m/s and rad/s. It would rock to and fro on its tires and a few hard corners for ever, where a real
 * one has settled into the ground.
 */
const LIES = { speed: 0.12, turning: 0.35, seconds: 2 };

/** What makes one car another than the next. */
export interface CarKind {
  /** Its file in the model library, and what it is called in the scene. */
  id: CarId;
  name: string;
  numbers: CarNumbers;
  /** Its solid body: one hull, or several parts for a 4x4, which has room between its wheels. */
  hull: Hull | readonly SolidPart[];
  /** What it really looks like, as boxes that stand on y = 0 half way between the axles: for signs that it hits, and for the shade and the dust around it. Without them it is taken for a low car. */
  boxes?: readonly Box[];
  gauges: GaugeSet;
  engine: DrivenEngine;
  /** It has no roof and no side windows. */
  open?: boolean;
  /** VehicleViews.mirrorsAtOnce. */
  mirrorsAtOnce?: number;
}

export class Car implements Vehicle {
  readonly name: string;
  readonly engineName: DrivenEngine;
  readonly open: boolean;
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
  readonly driveline: Driveline | null;
  /** What a 4x4 has beyond a car, or null. */
  readonly offroad: FourByFour | null;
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
    this.open = kind.open ?? false;
    this.views = {
      hood: mount(views.hood), driver: mount(views.driver), back: { ...views.back, at: mount(views.back.at) },
      chaseTarget: mount(views.chase.aim), chaseDistance: views.chase.behind, chaseHeight: views.chase.above,
      mirrors: { inside: mirror('inside', 1), left: mirror('left', 1), right: mirror('right', -1) }, mirrorsAtOnce: kind.mirrorsAtOnce,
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
    const parts: readonly SolidPart[] = 'roof' in kind.hull ? [{ points: shell(CAR, kind.hull) }] : kind.hull;
    const solid = ({ points }: SolidPart, groups: number): RAPIER.Collider => world.createCollider(RAPIER.ColliderDesc.convexHull(points)!
      .setTranslation(0, -CAR.centerOfMassHeight, 'roof' in kind.hull ? middle.z : MIDDLE).setDensity(0).setFriction(CAR.bodyFriction).setCollisionGroups(groups), this.body);
    for (const part of parts) if (!part.axle) solid(part, part.steel ? COLLIDES.steelAbove : COLLIDES.vehicle);
    /** What is made to touch the ground is there once more: the engine tells where, and SkidPlates.ts pushes. */
    const steel = parts.filter((part) => part.steel).map((part) => {
      const collider = solid(part, COLLIDES.steel);
      collider.setSolverGroups(0);
      return { ...part, collider };
    });
    this.body.recomputeMassPropertiesFromColliders(); // without this Rapier thinks the car weighs nothing

    const tyres = tyresOf(CAR);
    this.chassis = new Chassis(physics, this.body, inertia, CAR.airDrag, wheelSpecs(CAR, tyres), CAR.downforce);
    this.advice = new WaterAdvice(this.chassis.wheels, (message) => ctx.say?.(message));
    this.engine = new Engine(CAR.engine);
    this.driveline = CAR.transfer ? new Driveline(CAR.transfer, this.chassis.wheels) : null;
    this.gearbox = new Gearbox(CAR.gearbox, this.engine, this.chassis.wheels.filter((w) => w.spec.driven), this.driveline ?? undefined);
    this.brakes = new Brakes(CAR.brakes, this.chassis, CAR.mass * G);
    this.stability = new StabilityControl(CAR.stability, this.chassis);
    this.feet = new Feet(CAR, this.gearbox, this.chassis);
    this.offroad = this.driveline ? new FourByFour(physics, this.body, ctx, CAR, { chassis: this.chassis, driveline: this.driveline, brakes: this.brakes, stability: this.stability, feet: this.feet, engine: this.engine, gearbox: this.gearbox }, steel, this.noises) : null;
    if (this.offroad) this.dash.offroad = this.offroad.dash;
    this.rim = new SteeringFeel(CAR.rim, this.chassis.wheels.slice(0, 2), CAR.steering.ratio, { abs: () => this.brakes.active });
    this.steering = new Steering(CAR.steering, CAR.wheelbase, FRONT, CAR.track.front, understeer(CAR, tyres), CAR.tires);
    this.handling = {
      steerFor: (curvature, pull) => this.steering.handsFor(curvature, pull), rearAxle: REAR, nose: MIDDLE + CAR.bodyAhead + CAR.size.length / 2, tail: this.tail, half: CAR.size.width / 2,
      sharpest: Math.tan(CAR.steering.maxAngle) / CAR.wheelbase, steers: CAR.steering.wheelRate / CAR.wheelbase, pulls: CAR.pulls, towed: () => null,
      rearSlip: slipAngle(CAR, tyres.rear, 1 - CAR.weightOnFront), wide: () => 0, manner: PHYSICS.autopilot,
    };
    this.bodies = [{
      object: this.object, rigid: this.body, width: size.width, height, length: size.length, middle, restHeight: CAR.centerOfMassHeight,
      ...(kind.boxes && { parts: into(kind.boxes, CAR.centerOfMassHeight, MIDDLE), wheels: wheelBoxes(this.chassis.wheels) }),
    }];
    // the model stands on y = 0, half way between its axles; the body turns about its centre of mass
    const sag = this.chassis.wheels.reduce((sum, { spec }) => sum + spec.weight / spec.tyreSpring / 4, 0);
    model.position.set(0, -CAR.centerOfMassHeight - sag, MIDDLE);
    this.object.add(model);
    this.looks = new CarModel(model, this.chassis.wheels, sag, WHEEL_NAMES, { eyes: CAR.views.driver, wipers: WIPERS.car, open: this.open });
    this.bodies[0]!.lamps = this.looks.lamps;
    this.cockpit = Cockpit.find(model, GAUGES[kind.gauges], kindOf(this.dash));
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

  get steel(): SkidPlates['scrapes'] | undefined {
    return this.offroad?.plates.scrapes;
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
      if (stability.rests) return 'Stability control is always off in 4L';
      stability.off = !stability.off;
      if (stability.off && this.driveline?.four) return `Stability control off. In 4H, wheels that spin below ${Math.round(PHYSICS.offroad.traction.below * MPS_TO_MPH)} mph are still held back.`;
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
    if ((what === 'engineBrake' || what === 'trailer') && !this.offroad) return 'This car does not have that'; // on the same keys the truck has one thing and the 4x4s another
    if (what === 'engineBrake' || what === 'trailer' || what === 'antiLock') return 'Only the truck has that';
    if (isOffroad(what)) return this.offroad?.command(what, this.speed) ?? 'Only the 4x4s have that';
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
    const asked = input.throttle > 0.02 || input.brake > 0.02 || input.steer !== 0 || (input.handbrake && gearbox.selector !== 'P') || !!input.cable || !!this.offroad?.busy;
    if (body.isSleeping()) {
      if (!asked) return; // parked: leave it alone
      body.wakeUp();
    }
    this.looks.remember();
    chassis.feel(this.ctx.ground, this.ctx.wetness);
    feet.move(dt, input);
    const reverse = gearbox.selector === 'R';
    steering.move(dt, input, chassis);

    const braking = feet.brake > 0.02 || input.handbrake;
    const speed = Math.abs(chassis.forward);
    const governed = clamp(((reverse ? CAR.reverseTopSpeed : CAR.topSpeed) - speed) / 1.5, 0, 1);
    let grip = 0;
    for (const w of chassis.wheels) grip += (w.spec.tyre.on(w.surface) * w.water.grip * CAR.tires.grip.across) / chassis.wheels.length;
    stability.watch(dt, chassis.forward * steering.curvature(steering.angle, speed), grip, braking, feet.throttle > 0.02);
    const pressed = Math.max(feet.brake, this.offroad?.brake(dt, feet.throttle > 0.02 && !braking, gearbox.selector === 'D' ? 1 : reverse ? -1 : 0) ?? 0);
    const lit = feet.holding || pressed > (this.lampsLit > 0 ? BRAKE_LAMPS.off : BRAKE_LAMPS.on);
    this.lampsLit = lit ? BRAKE_LAMPS.seconds : Math.max(0, this.lampsLit - dt);
    const pulled = this.offroad?.winch.moves ?? false; // in P too: nobody has to think of neutral
    const parked = !pulled && (gearbox.selector === 'P' || feet.holding);
    this.parking = input.handbrake;
    brakes.apply(dt, parked ? Math.max(pressed, CAR.brakes.hold) : pressed, input.handbrake || (gearbox.selector === 'P' && !pulled), stability.help);
    this.offroad?.throttle(feet.throttle, braking);
    const pedal = braking ? 0 : feet.throttle * governed;
    engine.drowned = this.offroad?.wading.drowned ?? false;
    engine.breathe(dt, pedal, Math.min(stability.engine, this.offroad?.engine ?? 1));
    gearbox.think(dt, chassis.forward, feet.throttle, feet.brake, chassis.slope, chassis.cornering, CAR.mass * (chassis.accelerating - G * this.pitch));
    this.offroad?.tick(dt, input.cable ?? 0, input.steering !== 'auto');
    chassis.advance((h) => {
      gearbox.turn(h, chassis);
      for (const w of chassis.wheels) if (!w.spec.driven) chassis.turnWheel(w, h, 0);
      this.offroad?.haul(h);
    });
    this.rim.tick();
    this.advice.tick(dt, input.steering !== 'auto');

    // once it stands still for good, let the physics engine forget about it
    const lies = this.upset && this.offroad !== null;
    const still = lies ? push.copy(body.linvel()).length() < LIES.speed && push.copy(body.angvel()).length() < LIES.turning : parked && Math.hypot(speed, chassis.leftward, chassis.yawRate) < STILL;
    this.quiet = still && !asked ? this.quiet + dt : 0;
    if (this.quiet > (lies ? LIES.seconds : 1)) body.sleep();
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
    dash.oil = vitals.oil(dash.rpm);
    dash.odometer = vitals.odometer;
    showSwitches(this);
    dash.lamps.parkingBrake = this.parking || gearbox.selector === 'P';
    dash.lamps.abs = this.brakes.active;
    dash.lamps.stability = stability.active;
    dash.lamps.stabilityOff = stability.off || stability.rests;
  }

  present(alpha: number): void {
    this.pose.show(this.object, alpha, this.ctx.origin);
    const tick = this.physics.dt;
    this.looks.pose((1 - alpha) * tick, tick, this.steeringWheel);
    Object.assign(this.looks.lamps, { brake: this.lampsLit > 0, reverse: this.gearbox.selector === 'R' });
    this.offroad?.present(this.object);
  }

  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void {
    this.looks.seenFrom(camera, from);
    this.offroad?.seenFrom(camera);
  }

  place(x: number, y: number, z: number, heading: number, speed = 0, _behind?: unknown, stood?: THREE.Quaternion): void {
    const { body, physics } = this;
    const { centerOfMassHeight, wheelbase, track } = this.n;
    const put = (span?: Span) => putDown(body, physics, this.ctx.ground, { x, y, z, heading, speed }, centerOfMassHeight, span);
    const g = put();
    if (stood) moveTo(body, { x: physics.toLocalX(x), y: y + LIFTED, z: physics.toLocalZ(z) }, stood, push.set(0, 0, 0));
    let feet = this.offroad?.standUp(!stood) ?? null;
    if (this.offroad && !stood && !feet) { // so far over that its wheels find no ground: that very spot may be the side of a rut or the face of a ledge
      put({ ahead: wheelbase / 2, aside: track.front / 2 });
      feet = this.offroad.standUp(true);
    }
    this.speed = speed;
    this.quiet = this.lampsLit = 0;
    this.upset = this.parking = false;
    this.feet.reset();
    this.chassis.reset(speed, g?.surface ?? 'asphalt');
    if (feet) this.chassis.wheels.forEach((w, i) => { w.lift = feet[i]!; });
    this.gearbox.reset(speed > 0 ? 'D' : 'P', speed);
    this.hands.put(this.gearbox.selector);
    this.brakes.reset();
    this.stability.reset();
    this.steering.reset();
    this.offroad?.putDown();
    this.rim.rest();
    this.showDash();
    const at = body.translation();
    this.pose.jump(physics.toMapX(at.x), at.y, physics.toMapZ(at.z), turn.copy(body.rotation()));
    this.present(1);
  }

  setUp(drive: Drive): void {
    this.offroad?.setUp(drive);
  }

  winchReaches(): boolean {
    return this.offroad?.winch.reaches() ?? false;
  }

  winchHolds(): boolean {
    return this.offroad?.winch.holds ?? false;
  }

  winchRights(): boolean {
    return this.offroad?.winch.righting ?? false;
  }

  dispose(): void {
    this.cockpit?.dispose();
    this.offroad?.dispose();
    this.looks.dispose();
    this.ctx.scene.remove(this.object);
    this.physics.world.removeRigidBody(this.body);
  }
}

/** What the player calls them, for messages about a model. */
const CALLED: Record<CarId, ModelPlan['what']> = { sedan: 'car', supercar: 'supercar', suv: 'SUV', open4x4: 'open 4x4' };

/** What the model of such a car has to fit. */
export function carPlan({ id, numbers: n }: CarKind): ModelPlan {
  const { size, track, wheelbase } = n;
  return {
    what: CALLED[id], length: size.length, wheels: WHEEL_NAMES,
    places: [1, -1].flatMap((end) => [1, -1].map((side) => ({ x: (side * (end > 0 ? track.front : track.rear)) / 2, z: (end * wheelbase) / 2, radius: wheelsOf(n, end > 0).radius }))),
    origin: 'on the ground, half way between the axles and between left and right', settings: `wheelbase and track under ${id}`, key: id, eyes: n.views.driver,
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
