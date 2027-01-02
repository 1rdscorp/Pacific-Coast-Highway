/**
 * What a 4x4 has beyond a car: a choice of driven wheels, lockers, hill descent control, tires whose pressure changes, a sway bar that lets go, steel underneath, a winch, and a body that wades. Each
 * has a file of its own here; this one puts them together. Car.ts asks it in every tick, and for every key that only a 4x4 understands.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { type Camera, type Object3D, Vector3 } from 'three';
import { PHYSICS } from '../../config/physics';
import { clamp, damp, wrapAngle } from '../../core/math';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { CarNumbers } from '../carSpec';
import type { Brakes } from '../parts/Brakes';
import type { Chassis } from '../parts/Chassis';
import { CrawlTraction } from '../parts/CrawlTraction';
import type { Driveline } from '../parts/Driveline';
import { type Engine, table } from '../parts/Engine';
import type { Feet } from '../parts/Feet';
import type { Gearbox } from '../parts/Gearbox';
import type { StabilityControl } from '../parts/StabilityControl';
import { isSealed } from '../parts/Tyre';
import type { Wheel } from '../parts/Wheel';
import type { Drive, Noise, OffroadCommand, OffroadDash, VehicleContext } from '../Vehicle';
import { OffroadAdvice, type OffroadState } from './Advice';
import { DriveModes } from './DriveModes';
import { HillDescent } from './HillDescent';
import { Lockers } from './Lockers';
import { SkidPlates } from './SkidPlates';
import type { SolidPart } from './solidParts';
import { standUp } from './standUp';
import { SwayBar } from './SwayBar';
import { TirePressure } from './TirePressure';
import { Wading } from './Wading';
import { Winch } from './Winch';
import { WinchRope } from './WinchRope';

/** The parts of the car that it works with. */
export interface Parts {
  readonly chassis: Chassis; readonly driveline: Driveline; readonly engine: Engine; readonly gearbox: Gearbox;
  readonly brakes: Brakes; readonly stability: StabilityControl; readonly feet: Feet;
}

/** The display follows the body with this half-life, seconds: it shall show how the vehicle stands, and not every stone. */
const TILTS = 0.06;
/** A rim on rock is heard if it has been free for so many seconds, and is as loud as it gets at this speed, m/s. */
const RIM_HIT = { after: 0.3, full: 2.5, least: 0.15 };
/** Slower than this it is not under way yet, m/s. */
const STANDS = 0.25;
/** With less than this share of its torque the engine is held back so much that the driver feels it. */
const REINED = 0.5;
/** The teeth of transfer case and lockers are heard this well, 0 to 1. */
const CLUNK = 0.7;
const { transfer: TRANSFER, traction: TRACTION, crawl: CRAWL } = PHYSICS.offroad;

export class FourByFour {
  readonly dash: OffroadDash;
  readonly modes: DriveModes;
  readonly lockers: Lockers;
  readonly descent: HillDescent;
  readonly pressure: TirePressure;
  readonly plates: SkidPlates;
  readonly winch: Winch;
  private readonly rope: WinchRope;
  readonly wading: Wading;
  private readonly swayBar: SwayBar | null;
  private readonly traction: CrawlTraction;
  private readonly advice: OffroadAdvice;
  private readonly now: OffroadState = { byHand: false, drive: '2H', lockers: 0, descent: false, tires: 'road', speed: 0, slope: 0, throttle: 0, brake: 0, paved: true, slides: 0, reined: false, held: false, hooked: false, righting: false };
  /** One of its keys has been pressed since the last tick. */
  private pressed = false;
  /** Seconds since each rim was last on rock. */
  private readonly free: number[];
  /** How far its lowest place is below the centre of mass, metres. */
  private readonly belly: number;

  constructor(
    private readonly physics: PhysicsWorld, private readonly body: RAPIER.RigidBody, ctx: VehicleContext, private readonly n: CarNumbers, private readonly parts: Parts,
    steel: readonly (SolidPart & { collider: RAPIER.Collider })[], private readonly noises: { what: Noise; strength: number }[],
  ) {
    const { chassis, driveline } = parts;
    const { wheels } = chassis;
    const [fl, fr, rl, rr] = wheels as [Wheel, Wheel, Wheel, Wheel];
    const { shape, modes, lockers, descent, pressure, swayBar, skidPlates, marks } = n.offroad!;
    const say = (message: string): void => ctx.say?.(message);
    const meshes = (): void => void noises.push({ what: 'meshes', strength: CLUNK });
    this.belly = n.centerOfMassHeight - n.groundClearance;
    this.free = wheels.map(() => Infinity);
    this.winch = new Winch(physics, body, ctx, n, chassis, noises);
    this.rope = new WinchRope(physics, ctx, this.winch);
    this.wading = new Wading(physics, body, ctx, n, chassis);
    this.dash = {
      shape, drive: '2H', shifting: false, rearLocked: false, frontLocked: null, locking: false, descent: { on: false, holds: false, mph: 0 },
      tires: { set: 'road', psi: pressure.psi.road, changing: false }, swayBar: null, winch: this.winch.dash, pitch: 0, roll: 0, marks,
    };
    this.modes = new DriveModes(modes, driveline, this.dash, meshes);
    this.lockers = new Lockers(lockers, driveline, this.dash, meshes);
    this.descent = new HillDescent(descent, this.dash);
    this.pressure = new TirePressure(pressure, wheels, this.dash);
    this.swayBar = swayBar ? new SwayBar(n.suspension.front.antiRollBar, [fl, fr], this.dash) : null;
    this.traction = new CrawlTraction(TRACTION, chassis, n.offroad!.againstSpin);
    this.advice = new OffroadAdvice(say);
    const between = { front: [fl, fr], rear: [rl, rr] } as const;
    this.plates = new SkidPlates(physics, body, chassis, ctx.ground, steel.map(({ collider, axle, aside = 0 }) => ({ collider, axle: axle ? between[axle] : null, aside })), skidPlates, noises);
    this.setUp('2H');
  }

  /** Share of its torque that the engine may give. */
  get engine(): number {
    return this.traction.engine;
  }

  /** What the player is told when he has pressed one of its keys. */
  command(what: OffroadCommand, speed: number): string {
    const { low } = this.modes;
    this.pressed = true;
    switch (what) {
      case 'driveMode': return this.modes.next(speed);
      case 'lockers': return this.lockers.next(speed, low);
      case 'hillDescent': return this.descent.next(speed, low);
      case 'tirePressure': return this.pressure.next(speed);
      case 'winch': return this.winch.hook(speed);
    }
  }

  /** Something that the driver has switched is still on its way, so the vehicle must not sleep. */
  get busy(): boolean {
    const { shifting, locking, tires } = this.dash;
    return this.pressed || shifting || locking || tires.changing;
  }

  /**
   * Once per tick, before the engine: what the throttle means when a foot has it so far down, 0 to 1. In the low range it does not ask for so much torque but for a pace, beyond that at which the
   * vehicle creeps anyway. So the engine gives what it takes to keep that, on the level as up a ledge. Hill descent control may ask for one of its own.
   */
  throttle(foot: number, braking: boolean): void {
    const { modes, descent, n, parts: { engine, gearbox } } = this;
    gearbox.easy = descent.on && foot < 0.02;
    engine.governor = null;
    if (!modes.low) return;
    const asks = braking ? 0 : gearbox.rpmIn(gearbox.gear, table(n.offroad!.pedal, foot));
    engine.governor = Math.max(n.engine.idleRpm + asks, CRAWL.follows * gearbox.rpmIn(gearbox.gear, descent.pace));
  }

  /**
   * Once per tick, after the driver's feet have moved and stability control has looked: works the switches, and brakes wheels that spin. Returns how far it has the brake pedal down by itself, 0 to 1.
   * `pulling`: a foot is on the throttle, and none on the brake. `way`: 1 in Drive, -1 in reverse, 0 otherwise.
   */
  brake(dt: number, pulling: boolean, way: 1 | -1 | 0): number {
    const { modes, lockers, descent, dash, n, parts: { chassis, driveline, brakes, stability, feet } } = this;
    const { forward, wheels } = chassis;
    this.pressed = false;
    modes.tick(dt);
    const { low } = modes;
    lockers.tick(dt, forward, low);
    this.pressure.tick(dt);
    this.swayBar?.tick(dt, low, forward);
    this.tilt(dt);
    feet.creeps = low;
    feet.descends = descent.on;
    stability.rests = low;
    stability.crawls = driveline.four && Math.abs(forward) < TRACTION.below;
    this.traction.watch(dt, pulling && driveline.four ? way : 0, driveline.locked.rear, stability.help.add as number[]);
    brakes.wet = this.wading.brakes;
    brakes.locks = dash.rearLocked && !n.offroad!.lockers.antiLock; // both wheels of the axle would be let go together
    const rolls = (wheels.reduce((sum, w) => sum + w.spin, 0) / wheels.length) * wheels[0]!.rolling;
    const hill = clamp((-Math.sign(forward) * Math.sin(dash.pitch)) / n.brakes.strength, 0, 1);
    descent.tick(dt, low, forward, rolls, feet.throttle, feet.brake, hill);
    if (modes.holds) return TRANSFER.brake;
    return this.winch.moves ? 0 : Math.max(descent.brake, low && pulling && way ? this.catch(way, forward, rolls) : 0);
  }

  /**
   * In the low range nobody can hold it with the left foot until the engine pulls hard enough for a steep hill. So the brakes come off only in the measure in which it does. Returns how far they are
   * down, 0 to 1.
   */
  private catch(way: 1 | -1, forward: number, rolls: number): number {
    const { dash, n, parts: { chassis, driveline } } = this;
    if (forward * way > STANDS || rolls * way > STANDS) return 0;
    const weight = n.mass * PHYSICS.world.gravity;
    const takes = weight * Math.sin(dash.pitch) * way * CRAWL.spare;
    const pulls = (driveline.shaft * way) / chassis.wheels[0]!.rolling;
    return takes > 0 ? clamp((takes - pulls) / (weight * n.brakes.strength), 0, 1) : 0;
  }

  /** Once per tick, before the wheels are turned. `cable` is 1 while the winch shall pull in and -1 while it shall let out. `byHand`: somebody drives, and not auto-drive. */
  tick(dt: number, cable: number, byHand: boolean): void {
    this.winch.tick(dt, cable);
    this.wading.tick(dt);
    this.plates.feel(dt);
    this.parts.chassis.wheels.forEach((w, i) => this.listen(dt, w, i));
    this.look(byHand);
    this.advice.tick(dt, this.now);
  }

  /** In every small step of the tick: what pushes and pulls at the body besides the wheels. */
  haul(h: number): void {
    this.winch.haul(h);
    this.wading.push();
    this.plates.press(h);
  }

  /** How the body stands against the horizon: how far the way ahead points up, and how far it is turned around that, which is half a turn on its roof. */
  private tilt(dt: number): void {
    const { dash, body } = this;
    const { x, y, z, w } = body.rotation();
    const follows = damp(TILTS, dt);
    const roll = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)); // of its own left and its own up, how much points up
    dash.pitch += (Math.asin(clamp(2 * (y * z - w * x), -1, 1)) - dash.pitch) * follows;
    dash.roll = wrapAngle(dash.roll + wrapAngle(roll - dash.roll) * follows); // the short way, also past the roof
  }

  /** What is going on, for whoever gives advice. */
  private look(byHand: boolean): void {
    const { now, modes, lockers, descent, dash, parts: { chassis, feet } } = this;
    now.byHand = byHand && !modes.holds;
    now.drive = modes.drive;
    now.lockers = lockers.wanted;
    now.descent = descent.on;
    now.tires = dash.tires.set;
    now.speed = chassis.forward;
    now.slope = chassis.slope;
    now.throttle = feet.throttle;
    now.brake = feet.brake;
    now.reined = this.traction.engine < REINED;
    now.held = this.winch.holds;
    now.hooked = this.winch.anchor !== null;
    now.righting = this.winch.righting;
    now.paved = true;
    now.slides = 0;
    for (const w of chassis.wheels) {
      now.paved &&= w.touching && isSealed(w.surface);
      now.slides = Math.max(now.slides, w.slide);
    }
  }

  /** A rim that comes down on rock through its tire is heard once, and again only when it has been free for a while. */
  private listen(dt: number, w: Wheel, i: number): void {
    const hits = w.touching && w.envelope !== null && w.envelope.bang > 0;
    if (hits && this.free[i]! > RIM_HIT.after) {
      const closing = -hub.copy(this.parts.chassis.speedAt(w.base)).addScaledVector(w.up, w.climb).dot(w.envelope!.blow);
      this.noises.push({ what: 'rimHit', strength: clamp(closing / RIM_HIT.full, RIM_HIT.least, 1) });
    }
    this.free[i] = hits ? 0 : this.free[i]! + dt;
  }

  /** Once per frame: what one sees of it besides the model of the vehicle, which stands where `vehicle` is. */
  present(vehicle: Object3D): void {
    this.rope.present(vehicle);
  }

  seenFrom(camera: Camera): void {
    this.rope.seenFrom(camera);
  }

  /** For a drive that begins: everything as it leaves the garage, in this drive mode. */
  setUp(drive: Drive): void {
    this.modes.put(drive);
    this.lockers.open();
    this.descent.off();
    this.pressure.put('road');
    this.swayBar?.close();
    this.traction.reset();
  }

  /** It has just been placed somewhere: fits it to the ground there, turned as well or only lifted. Returns how far its wheels are up in their springs then, metres, or null if there is no ground. */
  standUp(turns: boolean): readonly number[] | null {
    return standUp(this.physics, this.body, this.parts.chassis.wheels, this.belly, turns);
  }

  /** And then it forgets what was before. Drive mode, lockers and tire pressure stay: whoever is put back in the middle of a field of rocks still needs them. */
  putDown(): void {
    this.winch.letGo();
    this.wading.dry();
    this.plates.lift();
    this.advice.placed();
    this.modes.put(this.modes.drive);
    this.pressure.finish();
    this.traction.reset();
  }

  dispose(): void {
    this.rope.dispose();
  }
}

/** How fast a hub moves. */
const hub = new Vector3();
