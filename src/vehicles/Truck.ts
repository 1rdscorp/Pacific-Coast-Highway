/**
 * The semi truck: a tractor with a sleeper, and the trailer that hangs on it. This file puts the parts together and looks after
 * coupling and uncoupling; how each part works is in parts/, the trailer has a file of its own, and every number is in
 * config/physics.ts under `truck` and `trailer`.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GAUGES } from '../config/gauges';
import { PHYSICS } from '../config/physics';
import { WIPERS } from '../config/wipers';
import { clamp, lerp } from '../core/math';
import type { DriveInput } from '../input/Input';
import { COLLIDES, type PhysicsWorld } from '../physics/PhysicsWorld';
import { AirLines } from './AirLines';
import type { CabGlass } from './CabGlass';
import { CarModel, TRACTOR_WHEEL_NAMES } from './CarModel';
import { Cockpit } from './Cockpit';
import { FORESIGHT, moveSelector, putDown, refusal, showSwitches, standsOn, touchDown } from './common';
import { FifthWheel } from './FifthWheel';
import { HandNoises } from './HandNoises';
import { AirBrakes } from './parts/AirBrakes';
import { Chassis } from './parts/Chassis';
import { Diesel } from './parts/Diesel';
import { Feet } from './parts/Feet';
import { Hitch } from './parts/Hitch';
import { Rebound } from './parts/Rebound';
import { Steering } from './parts/Steering';
import { SteeringFeel } from './parts/SteeringFeel';
import { TractionControl } from './parts/TractionControl';
import { TruckGearbox } from './parts/TruckGearbox';
import { boostPressure, oilPressure, Vitals } from './parts/Vitals';
import type { Wheel } from './parts/Wheel';
import { SmoothPose } from './SmoothPose';
import { plainTractor, plainTrailer, tractorPlan, trailerPlan } from './plainTruck';
import { putTogether } from './putTogether';
import { EXTRA_ROUNDS, Trailer } from './Trailer';
import { TruckAdvice } from './TruckAdvice';
import { tractorParts, wheelBoxes } from './truckShape';
import { driveWeight, FRONT, onPlate, PLATE, REAR, tractorShells, tractorWheels, turning, type LoadName } from './truckSpec';
import { allDark, allOff, isOffroad } from './Vehicle';
import type { Dash, EngineNote, Handling, MirrorView, Noise, Outlook, Outside, Towed, TruckDash, TyreContact, Vehicle, VehicleBody, VehicleCommand, VehicleContext, VehicleViews } from './Vehicle';
import { WaterAdvice } from './WaterAdvice';

const TRUCK = PHYSICS.truck;
const VAN = PHYSICS.trailer;
const G = PHYSICS.world.gravity;
/** The brake lamps come on when the pedal is this far down, go out below the second number, and stay on for so many seconds at least. */
const BRAKE_LAMPS = { on: 0.03, off: 0.01, seconds: 0.4 };
/** The air lines are taken off the trailer, or put on, while the legs are this far down, 0 to 1. */
const LINES_OFF = [0.55, 0.9] as const;
/** What the jaws of the plate take. */
const JAWS = VAN.hitch.jaws;
/** From this far away the driver is told where the kingpin is, metres, unless the tractor drives away faster than this, m/s. */
const GUIDE = 60;
const LEAVING = 2.2;
/** Tractor and trailer face the same way, more or less: the angle between them is smaller than this, radians. */
const FACING = 1.2;
/** This near it the tractor should back up no faster than the jaws allow, metres. */
const SLOWER = 6;
/** The kingpin counts as straight behind when it is this near the middle, until it is further off than that, metres: 6 and 8 inches. */
const STRAIGHT = [0.15, 0.2] as const;
/** The driver is told so after backing up past the kingpin, up to this far from it, metres. */
const MISSED = 8;
/** A trailer that was left behind is frozen when it is further away than this, because the ground there goes away. Metres. */
const FREEZE = 230;
/** Put down again within this distance, metres, its brakes are as hot as they were. */
const SAME_PLACE = 400;
/** The driver is taking a bend when the wheel is turned this far, 0 to 1. */
const STEERS = 0.3;
/** Slower than this the truck stands, m/s. */
const STILL = 0.05;
/** What has stood still for so long is left alone by the physics engine, seconds. */
const SLEEPS = 1.5;
const LEGS_MOVE = 'The legs of the trailer are still moving';

type Coupling = 'on' | 'lowering' | 'off' | 'raising';

export class Truck implements Vehicle {
  readonly name = 'Harraven Homeward';
  readonly engineName = 'truck';
  readonly open = false;
  readonly object = new THREE.Group();
  readonly views: VehicleViews = {
    hood: mount(TRUCK.views.hood), hoodDown: TRUCK.views.hoodDown, driver: mount(TRUCK.views.driver), back: { ...TRUCK.views.back, at: mount(TRUCK.views.back.at) },
    chaseTarget: mount(TRUCK.views.chase.aim), chaseDistance: TRUCK.views.chase.behind, chaseHeight: TRUCK.views.chase.above,
    chaseTrailer: TRUCK.views.chaseTrailer, portrait: { from: mount(TRUCK.views.portrait.from), aim: mount(TRUCK.views.portrait.aim) },
    mirrors: {
      left: mirror('flat', 1), right: mirror('flat', -1),
      left_wide: { ...mirror('wide', 1), also: ['left_hood'] }, right_wide: { ...mirror('wide', -1), also: ['right_hood'] },
    },
    panels: true,
  };
  readonly handling: Handling;
  readonly bodies: readonly VehicleBody[];
  readonly outside: Outside = allOff();
  readonly engineNote: EngineNote = { rpm: TRUCK.engine.idleRpm, load: 0, brake: 0, boost: 0, cut: false };
  readonly noises: { what: Noise; strength: number }[] = [];
  private readonly hands = new HandNoises(this.noises);
  readonly dash: Dash & { truck: TruckDash };
  readonly tyres: TyreContact[];
  /** What the tractor has without its trailer. */
  private readonly alone: { readonly bodies: readonly VehicleBody[]; readonly tyres: readonly TyreContact[] };
  speed = 0;
  wheelsDown = 0;
  upset = false;
  hint: string | null = null;

  readonly cockpit: Cockpit | null;
  readonly chassis: Chassis;
  readonly trailer: Trailer;
  readonly hitch: Hitch;
  readonly engine: Diesel;
  readonly gearbox: TruckGearbox;
  readonly brakes: AirBrakes;
  readonly traction: TractionControl;
  readonly steering: Steering;
  readonly rim: SteeringFeel;
  readonly feet: Feet;
  readonly vitals = new Vitals(TRUCK.vitals);
  /** The tractor's anti-lock brakes and traction control are switched off. */
  aidsOff = false;
  /** Step of the engine brake, 0 for off. */
  engineBrake = 0;
  private readonly rebound: Rebound;
  private readonly rigid: RAPIER.RigidBody;
  private readonly pose = new SmoothPose();
  private readonly plate: FifthWheel;
  private readonly looks: CarModel;
  private readonly lines: AirLines;
  private readonly wheels: Wheel[];
  private readonly help: { add: number[]; share: number[] };
  private coupling: Coupling = 'on';
  /** How far the legs are down, 0 to 1, and how far they reach then. */
  private legs = 0;
  private reach = 0;
  /** The jaws may lock: the kingpin has been clear of them since the trailer was let go, or the tractor backs up. */
  private clear = false;
  private parking = false;
  /** Seconds for which everything has stood still, and the trailer by itself. */
  private quiet = 0;
  private trailerQuiet = 0;
  private lampsLit = 0;
  private slides = 0;
  private straight = false;
  /** The tractor has backed up past the kingpin. */
  private missed = false;
  /** How far the kingpin is from its place in the plate, metres. 0 while the trailer is on. */
  private far = 0;
  /** After running out of air: the pedals have been let go since it came back. */
  private eased = false;
  private readonly advice: TruckAdvice;
  private readonly waterAdvice: WaterAdvice;

  constructor(private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext, readonly load: LoadName, models: { tractor: THREE.Object3D; trailer: THREE.Object3D }) {
    this.object.name = 'tractor';
    this.advice = new TruckAdvice((message) => ctx.say?.(message));
    ctx.scene.add(this.object);
    const { world } = physics;
    const { inertia, size, bodywork, centerOfMassHeight } = TRUCK;
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(true).setSoftCcdPrediction(FORESIGHT).setAdditionalSolverIterations(EXTRA_ROUNDS)
      .setAdditionalMassProperties(TRUCK.mass, { x: 0, y: 0, z: 0 }, { x: inertia.pitch, y: inertia.yaw, z: inertia.roll }, { x: 0, y: 0, z: 0, w: 1 }));
    for (const shell of tractorShells()) {
      world.createCollider(RAPIER.ColliderDesc.convexHull(shell)!.setTranslation(0, -centerOfMassHeight, PLATE.z)
        .setDensity(0).setFriction(TRUCK.bodyFriction).setCollisionGroups(COLLIDES.vehicle), this.rigid);
    }
    this.rigid.recomputeMassPropertiesFromColliders();
    this.chassis = new Chassis(physics, this.rigid, inertia, TRUCK.airDrag, tractorWheels(load));
    this.waterAdvice = new WaterAdvice(this.chassis.wheels, (message) => ctx.say?.(message));
    this.trailer = new Trailer(physics, ctx, load, models.trailer);
    this.hitch = new Hitch(VAN.hitch, physics, this.rigid, this.trailer.rigid, PLATE, this.trailer.pin, onPlate(load));
    this.rebound = new Rebound(TRUCK.thrownBack, world);
    this.wheels = [...this.chassis.wheels, ...this.trailer.chassis.wheels];
    this.engine = new Diesel(TRUCK.engine);
    this.gearbox = new TruckGearbox(TRUCK.gearbox, this.engine, this.chassis.wheels.filter((w) => w.spec.driven));
    this.brakes = new AirBrakes(TRUCK.brakes, this.chassis, this.trailer.chassis, physics.dt);
    this.brakes.heard = (what, strength) => { this.noises.push({ what, strength }); };
    this.traction = new TractionControl(TRUCK.traction, TRUCK.traction.hardest);
    this.help = { add: this.chassis.wheels.map(() => 0), share: this.chassis.wheels.map(() => 1) };
    this.feet = new Feet(TRUCK, this.gearbox, this.chassis);
    const turns = turning(load);
    const { insists } = TRUCK.steering;
    const steering = { ...TRUCK.steering, insists: { ...insists, limit: insists.limit[load] } };
    this.rim = new SteeringFeel(TRUCK.rim, this.chassis.wheels.filter((w) => w.spec.steered), TRUCK.steering.ratio, { abs: () => this.brakes.active });
    this.steering = new Steering(steering, TRUCK.wheelbase, FRONT, TRUCK.track.front, turns.understeer, TRUCK.tires);
    this.handling = {
      steerFor: (curvature, pull) => this.steering.handsFor(curvature, pull), rearAxle: REAR, nose: FRONT + TRUCK.bodywork.nose, tail: TRUCK.bodywork.end - FRONT, half: size.width / 2,
      sharpest: Math.tan(TRUCK.steering.maxAngle) / TRUCK.wheelbase, steers: TRUCK.steering.wheelRate / TRUCK.wheelbase, pulls: VAN.loads[load].pulls, towed: () => this.towed, rearSlip: turns.rearSlip,
      // half of what the trailer cuts off
      wide: (curvature) => (this.coupled ? Math.min(TRUCK.autopilot.widest, (Math.abs(curvature) * (VAN.wheelbase ** 2 + TRUCK.wheelbase ** 2)) / 4) : 0),
      manner: { ...PHYSICS.autopilot, ...TRUCK.autopilot },
    };
    const height = size.height - bodywork.clearance;
    const middle = new THREE.Vector3(0, bodywork.clearance + height / 2 - centerOfMassHeight, FRONT + bodywork.nose - size.length / 2);
    this.bodies = [{
      object: this.object, rigid: this.rigid, width: size.width, height, length: size.length, middle, restHeight: centerOfMassHeight,
      parts: tractorParts(), wheels: wheelBoxes(this.chassis.wheels),
    }, this.trailer.body];
    // the model stands on y = 0 under the kingpin; the body turns about its centre of mass
    const sag = this.chassis.wheels.reduce((sum, { spec }) => sum + spec.weight / spec.tyreSpring / this.chassis.wheels.length, 0);
    models.tractor.position.set(0, -centerOfMassHeight - sag, PLATE.z);
    this.object.add(models.tractor);
    this.plate = new FifthWheel(models.tractor);
    this.looks = new CarModel(models.tractor, this.chassis.wheels, sag, TRACTOR_WHEEL_NAMES, { eyes: TRUCK.views.driver, wipers: WIPERS.truck });
    this.bodies[0]!.lamps = this.looks.lamps;
    this.cockpit = Cockpit.find(models.tractor, GAUGES.truck);
    this.lines = new AirLines(models.tractor, models.trailer);
    const { engine, brakes } = TRUCK;
    /** Drum temperature at which only this share of an emergency stop is left, degrees Fahrenheit. */
    const fade = (share: number) => {
      let at = 93;
      while (this.brakes.left(at) > share) at++;
      return at * 1.8 + 32;
    };
    this.dash = {
      selector: 'P', gear: 0, rpm: engine.idleRpm, redline: engine.redline, maxRpm: 2500,
      lamps: allDark(),
      truck: {
        air: { front: 0, rear: 0, applied: 0 }, lowAir: brakes.warning, mostAir: 150, drum: 0, fades: fade(0.8), half: fade(0.5),
        engineBrake: 0, engineBrakeSteps: engine.steps.length, retarding: false, trailer: 'on', oil: 0, boost: 0,
      },
      fuel: 0, coolant: 0, odometer: 0,
    };
    this.tyres = this.wheels.map((w) => ({
      touching: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: w.spec.width, ...(w.spec.dual ? { dual: w.spec.dual } : {}), left: w.left,
      load: 0, speed: 0, slide: 0, heat: 0,
    }));
    this.alone = { bodies: this.bodies.slice(0, 1), tyres: this.tyres.slice(0, this.chassis.wheels.length) };
  }

  get joined(): readonly VehicleBody[] {
    return this.coupled ? this.bodies : this.alone.bodies;
  }

  get rolling(): readonly TyreContact[] {
    return this.coupled ? this.tyres : this.alone.tyres;
  }

  private get coupled(): boolean {
    return this.coupling !== 'off';
  }

  private get legsMove(): boolean {
    return this.coupling === 'lowering' || this.coupling === 'raising';
  }

  /** The trailer as auto-drive sees it, while it is on. */
  private get towed(): Towed | null {
    const { van, object, trailer, coupled } = this;
    if (!coupled) return null;
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    pulled.set(0, 0, 1).applyQuaternion(trailer.object.quaternion);
    van.turned = Math.atan2(forward.x * pulled.z - forward.z * pulled.x, forward.x * pulled.x + forward.z * pulled.z);
    return van;
  }
  private readonly van = { pin: -PLATE.z, ahead: VAN.kingpin, behind: VAN.size.length - VAN.kingpin, base: VAN.wheelbase, half: VAN.size.width / 2, turned: 0 };

  /** From the tractor's centre of mass to the back of the trailer, or to the end of its own frame. */
  get tail(): number {
    return this.coupled ? this.room : TRUCK.bodywork.end - FRONT;
  }
  readonly room = VAN.size.length - VAN.kingpin - PLATE.z;
  readonly steeringLock = TRUCK.steering.maxAngle * TRUCK.steering.ratio;

  get steeringWheel(): number {
    return -this.steering.angle * TRUCK.steering.ratio;
  }

  get glass(): CabGlass | null {
    return this.looks.glass;
  }

  details(): string[] {
    const aim = (v: number, plus: string, minus: string) => `${Math.abs(v / G).toFixed(2)} g ${v >= 0 ? plus : minus}`;
    const { chassis, brakes, trailer } = this;
    const lines = [`${aim(chassis.accelerating, 'forward', 'braking')}  ${aim(chassis.cornering, 'left', 'right')}  trailer ${aim(trailer.chassis.cornering, 'left', 'right')}, turned ${((this.hitch.angle * 180) / Math.PI).toFixed(0)}°`,
      'wheels          load   slip angle  spin   spring   drum  on'];
    const heats = brakes.heats;
    const names = ['steer', 'drive 1', 'drive 2', 'trailer 1', 'trailer 2'];
    this.wheels.forEach((w, i) => {
      const cell = (text: string, width: number) => text.padStart(width);
      const angle = w.touching && Math.abs(w.vx) > 1 ? (Math.atan2(-w.vy, Math.abs(w.vx)) * 180) / Math.PI : 0;
      lines.push(`${`${names[i >> 1]} ${i % 2 ? 'R' : 'L'}`.padEnd(12)}${cell(`${Math.round(w.load / 4.448)} lb`, 10)}${cell(`${angle.toFixed(1)}°`, 9)}`
        + `${cell(`${(w.spinSlip * 100).toFixed(0)}%`, 9)}${cell(`${(w.lift * 39.37).toFixed(1)} in`, 9)}${cell(`${Math.round(heats[i]! * 1.8 + 32)}°F`, 8)}  ${standsOn(w)}`);
    });
    return lines;
  }

  command(what: VehicleCommand): string | null {
    const { gearbox, feet } = this;
    if (what === 'antiLock') {
      this.aidsOff = !this.aidsOff;
      return this.aidsOff ? 'Tractor: anti-lock brakes and traction control off' : 'Tractor: anti-lock brakes and traction control on';
    }
    if (what === 'engineBrake') {
      const { steps } = TRUCK.engine;
      this.advice.knowsEngineBrake();
      this.engineBrake = (this.engineBrake + 1) % (steps.length + 1);
      return this.engineBrake ? `Engine brake: step ${this.engineBrake} of ${steps.length}` : 'Engine brake off';
    }
    if (what === 'trailer') return this.coupleOrNot();
    if (what === 'stability') return 'Only the car has that';
    if (isOffroad(what)) return 'Only the 4x4s have that';
    if (what === 'automatic') {
      gearbox.manual = false;
      feet.handsOff();
      return null;
    }
    if (what === 'gearbox') {
      gearbox.manual = !gearbox.manual;
      return gearbox.manual ? 'Manual shifting: {shiftUp} up, {shiftDown} down' : 'Automatic shifting';
    }
    if (this.legsMove) return LEGS_MOVE; // it is parked as soon as they have
    const step = what === 'shiftUp' ? 1 : -1;
    const moved = moveSelector(step, gearbox, this.speed, feet);
    if (moved) return moved;
    const refused = gearbox.shift(step, this.speed);
    if (refused) return refusal(refused, step);
    const wasAutomatic = !gearbox.manual;
    gearbox.manual = true;
    return wasAutomatic ? 'Manual shifting. {gearbox} goes back to automatic.' : null;
  }

  /** The key for the trailer: lets it go, or says what to do to get it back. */
  private coupleOrNot(): string | null {
    if (this.legsMove) return LEGS_MOVE;
    if (this.coupling === 'off') return 'To couple, back up slowly until the kingpin locks';
    if (Math.abs(this.speed) > STILL) return 'Stop before you uncouple the trailer';
    if (this.upset) return 'Not while the truck lies on its side';
    this.coupling = 'lowering';
    this.reach = this.trailer.reach();
    return 'Uncoupling: trailer brakes on, legs going down';
  }

  tick(dt: number, input: DriveInput): void {
    this.rebound.beforeStep(this.bodies);
    const { rigid, chassis, trailer, gearbox, engine, brakes, steering, feet, traction, help } = this;
    this.vitals.tick(dt, engine, this.speed);
    this.hands.tick(gearbox.selector, gearbox.shifting, false); // its parking brake works with air, and AirBrakes.ts tells about that
    const { ground, wetness } = this.ctx;
    const working = this.legsMove;
    const asked = working || input.throttle > 0.02 || input.brake > 0.02 || input.steer !== 0 || (input.handbrake && gearbox.selector !== 'P');
    if (rigid.isSleeping()) {
      if (!asked) { // parked: leave it alone
        brakes.rest(dt, this.coupling === 'on', engine.rpm);
        if (brakes.popped) this.hint = this.refill(false);
        return;
      }
      rigid.wakeUp();
      if (this.coupled) trailer.rigid.wakeUp();
    }
    this.looks.remember();
    trailer.looks.remember();
    const touched = this.coupling === 'off' && this.touches();
    if (touched) trailer.rigid.wakeUp();
    const pulls = trailer.rigid.isEnabled() && !trailer.rigid.isSleeping();
    chassis.held = this.hitch.closed;
    chassis.feel(ground, wetness);
    if (pulls) trailer.chassis.feel(ground, wetness);
    feet.move(dt, input);
    const lit = feet.holding || feet.brake > (this.lampsLit > 0 ? BRAKE_LAMPS.off : BRAKE_LAMPS.on);
    this.lampsLit = lit ? BRAKE_LAMPS.seconds : Math.max(0, this.lampsLit - dt);
    steering.move(dt, input, chassis);

    const reverse = gearbox.selector === 'R';
    const standing = feet.holding || working; // the brakes hold the truck while its driver does nothing
    const parked = gearbox.selector === 'P' || standing;
    const braking = feet.brake > 0.02 || input.handbrake || parked;
    const speed = Math.abs(chassis.forward);
    const governed = clamp(((reverse ? TRUCK.reverseTopSpeed[this.far < TRUCK.reverseTopSpeed.near ? 'slow' : 'alone'] : TRUCK.topSpeed) - speed) / 0.7, 0, 1);
    const pedal = braking ? 0 : feet.throttle * governed;
    help.add.fill(0);
    if (this.aidsOff) {
      traction.reset();
      this.dash.lamps.stability = false;
    } else if (traction.watch(dt, chassis.wheels, pedal > 0.02, help.add) > 0.3) this.dash.lamps.stability = true;
    else if (traction.engine === 1) this.dash.lamps.stability = false;
    brakes.off = this.aidsOff;
    this.parking = input.handbrake || gearbox.selector === 'P' || working;
    const hadAir = !brakes.popped;
    brakes.apply(dt, standing ? Math.max(feet.brake, TRUCK.brakes.hold) : feet.brake, this.parking, this.coupling === 'on', engine.rpm, help);
    if (hadAir && brakes.popped) this.ctx.say?.('Out of air: the parking springs have locked the wheels.');
    const refill = brakes.popped ? this.refill(input.throttle > 0.02 || input.brake > 0.02) : null;

    // The engine brake holds only the driven wheels. On loose ground that can push the tractor out of line, so it lets go when they slide.
    const { steps, brakeSlides } = TRUCK.engine;
    const sliding = !this.aidsOff && chassis.wheels.some((w) => w.spec.driven && w.load > 0 && speed > 3 && w.spinSlip < -brakeSlides.share);
    this.slides = sliding ? brakeSlides.seconds : Math.max(0, this.slides - dt);
    const switched = this.engineBrake ? steps[this.engineBrake - 1]! : 0;
    const retarder = this.slides > 0 || reverse ? 0 : input.retarder ?? switched;
    engine.breathe(dt, pedal, Math.min(traction.engine, gearbox.pull), gearbox.closed ? retarder : 0);
    gearbox.think(dt, {
      speed: chassis.forward, pedal, brake: feet.brake, retarder, switched: input.retarder === undefined, turning: chassis.cornering, mass: this.mass, resistance: this.resistance(speed),
    });
    const drives = !braking && !brakes.popped; // out of air the clutch stays open, so that the engine can turn fast and pump
    chassis.advance((h) => {
      gearbox.turn(h, chassis, pedal, drives);
      for (const w of chassis.wheels) if (!w.spec.driven) chassis.turnWheel(w, h, 0);
    });
    if (pulls) trailer.chassis.advance((h) => { for (const w of trailer.chassis.wheels) trailer.chassis.turnWheel(w, h, 0); });
    this.hitch.tick(dt);
    this.couple(dt);
    this.advice.tick(dt, {
      trailer: this.coupling === 'on' ? this.load : null, byHand: input.retarder === undefined, speed: chassis.forward, slope: chassis.slope, pedal: feet.brake,
      drum: this.dash.truck.drum, fades: this.dash.truck.fades, engineBrake: this.engineBrake, steps: steps.length, pull: this.bendPull, upset: this.upset,
    });
    this.rim.tick();
    this.waterAdvice.tick(dt, input.steering !== 'auto');
    if (this.upset) this.hint = this.advice.tipped ? 'Too fast for that bend.' : null;
    else if (refill) this.hint = refill;

    // once everything stands still for good, let the physics engine forget about it
    const moving = Math.max(Math.hypot(speed, chassis.leftward, chassis.yawRate), pulls ? Math.hypot(trailer.chassis.leftward, trailer.chassis.yawRate, trailer.chassis.forward) : 0);
    this.quiet = parked && !asked && moving < 0.004 ? this.quiet + dt : 0;
    // A trailer that stands alone sleeps by itself, until the tractor touches it. Rapier would go on moving it then, asleep or not, with the
    // last forces of wheels that nobody works out any more.
    const { forward, leftward, yawRate } = trailer.chassis;
    this.trailerQuiet = this.coupling === 'off' && pulls && !touched && Math.hypot(forward, leftward, yawRate) < 0.004 ? this.trailerQuiet + dt : 0;
    if (this.quiet > SLEEPS) {
      rigid.sleep();
      if (pulls) trailer.rigid.sleep();
    } else if (this.trailerQuiet > SLEEPS) trailer.rigid.sleep();
  }

  disturb(): void {
    this.quiet = this.trailerQuiet = 0;
    for (const { rigid } of this.bodies) if (rigid.isEnabled() && rigid.isSleeping()) rigid.wakeUp();
  }

  /** The pull to the side on the trailer while a bend is to blame for it, g. A slope beside the road or a guardrail pushes it as well. */
  private get bendPull(): number {
    const { cornering, wheels } = this.trailer.chassis;
    const onRoad = wheels.some((w) => w.touching && (w.surface === 'asphalt' || w.surface === 'concrete'));
    return onRoad && Math.abs(this.steering.hands) > STEERS ? Math.abs(cornering) / G : 0;
  }

  private get mass(): number {
    return TRUCK.mass + (this.coupled ? VAN.loads[this.load].mass : 0);
  }

  /** Force that it takes to keep this speed on this hill, N. */
  private resistance(speed: number): number {
    const drag = TRUCK.airDrag + (this.coupled ? VAN.airDrag : 0);
    return this.mass * G * (this.chassis.slope + PHYSICS.surfaces.asphalt.rolling - TRUCK.tires.easier) + drag * speed * speed;
  }

  /**
   * Once per tick after the truck has run out of air: what its driver should know. When there is enough again, the parking springs let go
   * as soon as a pedal is pressed anew: as real drivers have to push their parking brake in, so that the truck does not set off by itself.
   */
  private refill(pressed: boolean): string | null {
    const { brakes } = this;
    if (!brakes.ready) {
      this.eased = false;
      return `Out of air: ${Math.floor(brakes.least)} psi. Hold {throttle} until it is ${TRUCK.brakes.parking.ready}.`;
    }
    if (!pressed) this.eased = true;
    else if (this.eased) brakes.release();
    else return 'The air is back. Let go of {throttle}, then press it to drive on.';
    return pressed ? null : 'The air is back. Press {throttle} to drive on.';
  }

  /** Moves the legs, opens and closes the jaws. */
  private couple(dt: number): void {
    const { trailer, hitch, chassis } = this;
    const drives = chassis.wheels.filter((w) => w.spec.air);
    const say = (text: string) => this.ctx.say?.(text);
    this.hint = null;
    if (this.coupling === 'lowering') {
      this.legs = Math.min(1, this.legs + dt / VAN.legs.seconds);
      trailer.stand(lerp(VAN.legs.raised, this.reach, this.legs));
      if (this.legs < 1) return;
      hitch.open();
      this.noises.push({ what: 'uncoupled', strength: 1 });
      for (const w of drives) w.carry(driveWeight(0));
      this.coupling = 'off';
      this.clear = false;
      this.feet.park(); // in reverse it would creep back by itself as soon as the legs have moved
      say('Uncoupled. Pull ahead slowly.');
    } else if (this.coupling === 'raising') {
      this.legs = Math.max(0, this.legs - dt / VAN.legs.seconds);
      trailer.stand(lerp(VAN.legs.raised, this.reach, this.legs));
      for (const w of drives) w.carry(lerp(driveWeight(onPlate(this.load)), driveWeight(0), this.legs));
      if (this.legs > 0) return;
      this.coupling = 'on';
      this.feet.park(); // in reverse it would creep back by itself as soon as the legs have moved
      say('Coupled. The trailer is ready.');
    } else if (this.coupling === 'off') this.approach();
  }

  /** The tractor touches the trailer that it has let go of, or nearly. */
  private touches(): boolean {
    const { rigid } = this.trailer;
    if (!rigid.isEnabled()) return false;
    let yes = false;
    for (let k = 0; k < rigid.numColliders(); k++) this.physics.world.contactPairsWith(rigid.collider(k), (other) => { yes ||= other.parent()?.handle === this.rigid.handle; });
    return yes;
  }

  /** Without the trailer: waits for the kingpin to come back into the jaws. */
  private approach(): void {
    const { hitch, chassis } = this;
    const at = hitch.apart(apart);
    const far = this.far = Math.hypot(at.x, at.z);
    if (at.z < -JAWS.clear || this.gearbox.selector === 'R') this.clear = true; // backing up at once locks the jaws again
    if (!this.clear || far > GUIDE || Math.abs(hitch.angle) > FACING) return; // nose to nose there is nothing to back up to
    const speed = Math.abs(chassis.forward);
    if (Math.abs(at.y) < 0.3 && Math.abs(at.z) < 2 * JAWS.ahead && Math.abs(at.x) < JAWS.aside && speed < JAWS.speed && at.z > -JAWS.ahead) {
      hitch.close();
      this.noises.push({ what: 'coupled', strength: 1 });
      this.coupling = 'raising';
      this.far = 0;
      this.ctx.say?.('The kingpin has locked. Raising the legs.');
      return;
    }
    // backing up further helps no more; whoever comes back to the trailer from behind has it ahead as well, but has missed nothing
    this.missed = at.z > JAWS.ahead && far < MISSED && (this.missed || chassis.forward < -STILL);
    if (this.missed) this.hint = 'You missed the kingpin. Pull ahead and line up again.';
    if (at.z > JAWS.ahead || chassis.forward > LEAVING) return;
    const feet = (m: number) => { const f = Math.abs(m) * 3.28084; return f < 3 ? `${Math.round(f * 12)} in` : `${Math.round(f)} ft`; };
    this.straight = Math.abs(at.x) < STRAIGHT[this.straight ? 1 : 0];
    const aside = this.straight ? 'straight behind you' : `${feet(at.x)} toward the ${at.x > 0 ? 'driver' : 'passenger'}'s side`; // left and right change places for whoever looks back
    this.hint = `Kingpin ${feet(at.z)} back, ${aside}${chassis.forward < -JAWS.speed && far < SLOWER ? '. Slower!' : ''}`;
  }

  afterStep(): void {
    const { rigid, trailer } = this;
    this.rebound.afterStep(this.joined, this.physics.dt);
    const at = rigid.translation();
    turn.copy(rigid.rotation());
    this.pose.record(this.physics.toMapX(at.x), at.y, this.physics.toMapZ(at.z), turn);
    const v = rigid.linvel();
    this.speed = forward.set(0, 0, 1).applyQuaternion(turn).dot(push.set(v.x, v.y, v.z));
    this.upset = up.set(0, 1, 0).applyQuaternion(turn).y < 0.5;
    if (trailer.rigid.isEnabled()) trailer.record();
    if (this.coupled) this.upset ||= up.set(0, 1, 0).applyQuaternion(turn.copy(trailer.rigid.rotation())).y < 0.5;
    else this.keepTrailer();
    this.wheelsDown = this.wheels.reduce((n, w) => n + (w.load > 0 ? 1 : 0), 0);
    this.showDash();
    const { heats } = this.brakes;
    this.wheels.forEach((w, i) => {
      const t = this.tyres[i]!;
      t.heat = heats[i]! * 1.8 + 32;
      touchDown(t, w, i < this.chassis.wheels.length ? at : trailer.rigid.translation(), this.physics);
    });
  }

  /** The ground under a trailer that was left far behind goes away, so it is frozen there until the tractor comes back. */
  private keepTrailer(): void {
    const { rigid } = this.trailer;
    const [a, b] = [rigid.translation(), this.rigid.translation()];
    const near = Math.hypot(a.x - b.x, a.z - b.z) < FREEZE;
    if (near !== rigid.isEnabled()) rigid.setEnabled(near);
  }

  private showDash(): void {
    const { dash, gearbox, brakes, engine, vitals } = this;
    dash.selector = gearbox.selector === 'D' && gearbox.manual ? 'M' : gearbox.selector;
    dash.gear = gearbox.selector === 'D' ? gearbox.gear : 0;
    dash.rpm = engine.rpm;
    this.engineNote.rpm = engine.rpm;
    this.engineNote.load = engine.load;
    this.engineNote.brake = engine.retarding;
    this.engineNote.boost = engine.blowing;
    dash.fuel = vitals.fuel;
    dash.coolant = vitals.coolant;
    dash.odometer = vitals.odometer;
    const t = dash.truck;
    t.oil = oilPressure(TRUCK.vitals.oil, engine.rpm, vitals.coolant);
    t.boost = boostPressure(TRUCK.vitals.boost, engine.rpm, engine.blowing);
    t.air.front = brakes.front;
    t.air.rear = brakes.drive;
    t.air.applied = brakes.applied;
    t.drum = brakes.hottestOf(this.coupled) * 1.8 + 32;
    t.engineBrake = this.engineBrake;
    t.retarding = engine.retarding > 0.3;
    t.trailer = this.coupling === 'on' ? 'on' : this.coupling === 'off' ? 'off' : 'busy';
    showSwitches(this);
    dash.lamps.parkingBrake = this.parking || brakes.popped;
    dash.lamps.abs = brakes.active;
    dash.lamps.antiLockOff = this.aidsOff;
    dash.lamps.lowAir = brakes.low;
    dash.lamps.hotBrakes = t.drum > t.fades;
  }

  present(alpha: number): void {
    const tick = this.physics.dt;
    this.pose.show(this.object, alpha, this.ctx.origin);
    this.looks.pose((1 - alpha) * tick, tick, this.steeringWheel);
    this.trailer.present(alpha);
    this.lines.present(clamp((LINES_OFF[1] - this.legs) / (LINES_OFF[1] - LINES_OFF[0]), 0, 1));
    Object.assign(this.looks.lamps, { brake: this.lampsLit > 0, reverse: this.gearbox.selector === 'R' });
    Object.assign(this.trailer.looks.lamps, { brake: this.lampsLit > 0, current: this.coupling === 'on' });
    this.plate.show(this.object, this.trailer.object, this.coupled ? 0 : this.hitch.apart(apart).length());
  }

  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void {
    this.looks.seenFrom(camera, from);
  }

  place(x: number, y: number, z: number, heading: number, speed = 0, behind?: (metres: number) => { x: number; y: number; z: number }): void {
    const { physics, rigid, chassis, trailer, hitch } = this;
    const { ground } = this.ctx;
    const last = rigid.translation();
    const moved = Math.hypot(physics.toMapX(last.x) - x, physics.toMapZ(last.z) - z) > SAME_PLACE;
    hitch.open();
    const g = putDown(rigid, physics, ground, { x, y, z, heading, speed }, TRUCK.centerOfMassHeight);
    const at = rigid.translation();
    const plate = push.copy(PLATE).applyQuaternion(turn.copy(rigid.rotation()));
    plate.set(physics.toMapX(at.x + plate.x), at.y + plate.y, physics.toMapZ(at.z + plate.z));
    const straight = (m: number) => {
      const [bx, bz] = [x - Math.sin(heading) * m, z + Math.cos(heading) * m];
      return { x: bx, y: ground.sample(bx, bz, y + 1)?.height ?? y, z: bz };
    };
    trailer.place(plate, (m) => (behind ?? straight)(m - PLATE.z), speed);
    for (const w of chassis.wheels) if (w.spec.air) w.carry(driveWeight(onPlate(this.load)));
    chassis.reset(speed, g?.surface ?? 'asphalt');
    // each of them has to know from the start what the other does to it
    const rests = onPlate(this.load);
    chassis.expect(push.set(0, -rests, 0), apart.copy(PLATE).applyQuaternion(turn.copy(rigid.rotation())));
    trailer.chassis.expect(push.set(0, rests, 0), apart.copy(trailer.pin).applyQuaternion(turn.copy(trailer.rigid.rotation())));
    hitch.close();
    this.coupling = 'on';
    this.legs = this.far = 0;
    this.speed = speed;
    this.quiet = this.trailerQuiet = this.lampsLit = this.slides = 0;
    this.upset = this.parking = false;
    this.advice.placed(moved);
    this.hint = null;
    this.feet.reset();
    this.gearbox.reset(speed > 0 ? 'D' : 'P', speed);
    this.brakes.reset(speed === 0, moved);
    this.hands.put(this.gearbox.selector);
    this.traction.reset();
    this.steering.reset();
    this.rim.rest();
    this.rebound.jump(this.bodies);
    this.showDash();
    const here = rigid.translation();
    this.pose.jump(physics.toMapX(here.x), here.y, physics.toMapZ(here.z), turn.copy(rigid.rotation()));
    this.present(1);
  }

  dispose(): void {
    this.hitch.open();
    this.lines.dispose();
    this.cockpit?.dispose();
    this.looks.dispose();
    this.ctx.scene.remove(this.object);
    this.physics.world.removeRigidBody(this.rigid);
    this.trailer.dispose();
  }
}

export function createTruck(physics: PhysicsWorld, ctx: VehicleContext, load: LoadName): Promise<Truck> {
  return putTogether(physics, ctx, { tractor: tractorPlan(), trailer: trailerPlan() }, ([tractor, trailer]) => (
    new Truck(physics, ctx, load, { tractor: tractor ?? plainTractor(), trailer: trailer ?? plainTrailer() })));
}

/** From the way the settings give a place to the way the truck needs it, from its centre of mass. */
function mount([left, up, ahead]: number[]): THREE.Vector3 {
  return new THREE.Vector3(left, up! - TRUCK.centerOfMassHeight, ahead! + PLATE.z);
}

/** The settings describe the mirrors on the left. `side` is 1 for those and -1 for the right. */
function mirror(kind: keyof typeof TRUCK.views.mirrors, side: 1 | -1): MirrorView {
  const { at: [aside, up, ahead], out, ...rest } = TRUCK.views.mirrors[kind];
  return { ...rest, at: mount([side * aside!, up!, ahead!]), left: side * out };
}

const forward = new THREE.Vector3();
const pulled = new THREE.Vector3();
const up = new THREE.Vector3();
const push = new THREE.Vector3();
const apart = new THREE.Vector3();
const turn = new THREE.Quaternion();
