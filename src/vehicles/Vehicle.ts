/** What the game, cameras, display and effects need from any vehicle: the car, or the truck with its trailer. */
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import type { Wetness } from '../conditions/Wetness';
import type { FloatingOrigin } from '../core/origin';
import type { DriveInput } from '../input/Input';
import type { Ground } from '../map/Ground';
import type { Surface } from '../map/types';
import type { Manner } from './Autopilot';
import type { Rim } from './parts/SteeringFeel';
import type { BodyLamps } from './BodyLamps';
import type { CabGlass } from './CabGlass';
import type { Cockpit } from './Cockpit';

/** What a vehicle needs from the game. It outlives the scenery, which is rebuilt when the picture quality changes. */
export interface VehicleContext {
  scene: THREE.Scene;
  origin: FloatingOrigin;
  ground: Ground;
  models: ModelLibrary;
  /** What rain has made of the ground. Without it everything is dry. */
  wetness?: Wetness;
  /** What the hook of a winch can hold on to within so many metres of a place on the map, nearest first. Without it there is nothing. */
  anchors?(x: number, z: number, reach: number): readonly WinchAnchor[];
  /** Tells the player something, for example that the trailer is on. */
  say?(message: string): void;
}

/** A tree, a boulder, a post, or a stake that has been driven into the ground, which holds the pull of a winch. Map coordinates of its middle at the height where the strap goes around it, and how thick it is there: half its width, metres. */
export interface WinchAnchor { readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly what: 'tree' | 'boulder' | 'post' | 'stake' }

/** A plain box in the frame of the body it belongs to: its middle and its size, metres. */
export interface Box { x: number; y: number; z: number; width: number; height: number; length: number }

/** One rigid part of a vehicle: the car, or a tractor and its trailer. The sizes are those of a box around its bodywork. */
export interface VehicleBody {
  /** Its frame: origin at the centre of mass, +z forward, +y up, +x left. */
  object: THREE.Object3D;
  /** The same body in the physics engine, whose coordinates PhysicsWorld.toMapX and toMapZ convert. */
  rigid: RAPIER.RigidBody;
  width: number; height: number; length: number;
  /** Middle of that box in the object's frame. */
  middle: THREE.Vector3;
  /** Height of the object's origin above the ground when it stands on its wheels. */
  restHeight: number;
  /**
   * What the bodywork really looks like, as a few boxes that overlap: for signs that it hits, and for the shade and the dust around
   * it. Without them a low body is taken for a car with a cabin, and a tall one for a single box.
   */
  parts?: readonly Box[];
  /** The wheels, one box for each tyre or pair of tyres. */
  wheels?: readonly Box[];
  /** The lamps on it. */
  lamps?: BodyLamps;
}

/** What one tyre does to the ground, for marks, dust and later sound. MAP coordinates. */
export interface TyreContact {
  /** False while the wheel is in the air; the rest then means nothing. */
  touching: boolean;
  /** Middle of the contact patch on the map, and which way is up there. */
  x: number; y: number; z: number;
  nx: number; ny: number; nz: number;
  surface: Surface;
  /** Tread width, metres. */
  width: number;
  /** Two tyres side by side: how far apart their middles are, metres. x, y and z are then half way between them. */
  dual?: number;
  /** The way its axle points, to the left, one metre long. A pair of tyres needs it: that is how they stand beside each other. */
  left?: { readonly x: number; readonly y: number; readonly z: number };
  /** How hard it presses on the ground, newtons. */
  load: number;
  /** Speed of the wheel over the ground, m/s. */
  speed: number;
  /** Speed at which the rubber slides over the ground, m/s: near 0 while it grips, `speed` when the wheel is locked. */
  slide: number;
  /** Of its brake drum, degrees Fahrenheit. Only for vehicles whose brakes can get hot enough to smoke. */
  heat?: number;
  /** How far the ground is from dry to the grip of a wet road, 0 to 1. */
  wet?: number;
  /** Millimetres of water that stand on it, and the share of the tyre that floats on that. */
  water?: number;
  lifted?: number;
}

/** The two arrows are those of the turn signals. */
export type Lamp = 'leftArrow' | 'rightArrow' | 'lowBeams' | 'highBeams' | 'parkingBrake' | 'abs' | 'stability' | 'stabilityOff' | 'antiLockOff' | 'lowAir' | 'hotBrakes';

/** None of them is lit, as when a vehicle has just been made. */
export const allDark = (): Record<Lamp, boolean> => ({
  leftArrow: false, rightArrow: false, lowBeams: false, highBeams: false, parkingBrake: false, abs: false, stability: false, stabilityOff: false, antiLockOff: false,
  lowAir: false, hotBrakes: false,
});

/** What a truck's dashboard has on top of a car's. */
export interface TruckDash {
  /** Air in the tanks of the front and of the rear brakes, and what the pedal sends to the brakes, psi. */
  air: { front: number; rear: number; applied: number };
  /** Below this the warning comes on, and the end of the scale, psi. */
  lowAir: number;
  mostAir: number;
  /** The hottest brake drum, degrees Fahrenheit, where brakes begin to hold less, and where they have lost half. */
  drum: number;
  fades: number;
  half: number;
  /** Step of the engine brake that is switched on, 0 for off, how many there are, and whether it is holding the truck back right now. */
  engineBrake: number;
  engineBrakeSteps: number;
  retarding: boolean;
  /** `busy` while the legs of the trailer go up or down. */
  trailer: 'on' | 'busy' | 'off';
  /** Pressure from the turbocharger, psi. */
  boost: number;
}

/** What turns: the rear wheels, all of them, or all of them through the low range. */
export type Drive = '2H' | '4H' | '4L';
/** Tires as hard as on the road, softer, or as soft as for sand. */
export type TirePressure = 'road' | 'trail' | 'sand';

/** What the dashboard of a 4x4 has on top of a car's. Angles are in radians. */
export interface OffroadDash {
  /** For the small picture of it. */
  shape: 'suv' | 'open';
  /** What has been chosen, and whether the gears are still on their way there. */
  drive: Drive;
  shifting: boolean;
  /** Differentials that are locked. Null if that axle has no locker. `locking`: one of them is still on its way, in or out. */
  rearLocked: boolean;
  frontLocked: boolean | null;
  locking: boolean;
  /** Hill descent control: switched on, holding the vehicle back right now, and the speed that it keeps, mph. */
  descent: { on: boolean; holds: boolean; mph: number };
  /** In the tires, psi, and whether that is still changing. */
  tires: { set: TirePressure; psi: number; changing: boolean };
  /** The front sway bar holds both sides together. Null if it cannot be let go. */
  swayBar: boolean | null;
  /** The winch: the hook is on something, feet of cable that are out, which way it turns now, and how hard it pulls, as a share of the most that it can, 0 to 1. */
  winch: { hooked: boolean; feet: number; turns: 'in' | 'out' | null; load: number };
  /** Nose up, and leaning to the right, radians: a quarter of a turn on its side, half a turn on its roof. From the first of the two marks on it is close to the limit, and from the second one on about to tip over. */
  pitch: number;
  roll: number;
  marks: Readonly<Record<'pitch' | 'roll', readonly [close: number, tips: number]>>;
}

/** Which turn signals are switched on. Hazard lights are both. */
export type Signal = 'off' | 'left' | 'right' | 'both';

/** What is switched on at the outside of a vehicle. Brake and reverse lamps go by themselves. */
export interface Outside {
  /** With the headlights go the tail lamps, the marker lamps and the one over the license plate. */
  headlights: 'off' | 'low' | 'high';
  /** Speed of the wipers, 0 for off: 1 now and then, 2 all the time, 3 fast. */
  wipers: 0 | 1 | 2 | 3;
  signal: Signal;
  /** Turn signals blink: true while their lamps are lit. */
  flash: boolean;
  /** The driver holds the horn. */
  horn: boolean;
}
/** Whether the turn signals of one side are lit at this moment. */
export const blinks = ({ signal, flash }: Outside, side: 'left' | 'right'): boolean => flash && (signal === side || signal === 'both');
/** Everything is off, as when a vehicle has just been made. */
export const allOff = (): Outside => ({ headlights: 'off', wipers: 0, signal: 'off', flash: false, horn: false });

/** What the instruments show. */
export interface Dash {
  /** Gear selector. M is D with the gears chosen by hand. */
  selector: 'P' | 'R' | 'N' | 'D' | 'M';
  /** The forward gear it is in, from 1. 0 in P, R and N. */
  gear: number;
  rpm: number;
  /** Where the red zone starts, and the end of the scale. */
  redline: number;
  maxRpm: number;
  /** Lamps that are lit. `abs` and `stability` are lit while they are working, and the arrows blink together with the lamps outside. */
  lamps: Record<Lamp, boolean>;
  /** Fuel in the tank, 0 to 1. */
  fuel: number;
  /** Of the water that cools the engine, degrees Fahrenheit. */
  coolant: number;
  /** Oil pressure of the engine, psi. Only where there is a dial for it. */
  oil?: number | undefined;
  /** Miles that it has been driven in its life. */
  odometer: number;
  truck?: TruckDash;
  offroad?: OffroadDash;
}

/** The three kinds of vehicles that differ in what their drivers switch and read. */
export type VehicleKind = 'car' | '4x4' | 'truck';
export const kindOf = ({ truck, offroad }: { readonly truck?: unknown; readonly offroad?: unknown }): VehicleKind => (truck ? 'truck' : offroad ? '4x4' : 'car');

/** The engines that somebody can sit behind, by their names in config/engineSounds.ts. */
export type DrivenEngine = 'sedan' | 'supercar' | 'suv' | 'open4x4' | 'truck';

/** What the engine does, for the sound of it. */
export interface EngineNote {
  rpm: number;
  /** Pull at the crankshaft as a share of the most that it can give at this speed, 0 to 1; or of what it takes to turn it without fuel, 0 to -1. */
  load: number;
  /** How hard the engine brake pulls, and how hard the turbocharger blows, 0 to 1. A car has neither. */
  brake: number;
  boost: number;
  /** Its limiter holds it back: at its top speed it gets fuel for a moment, then none, again and again. `load` is then what it would do if it were allowed to. */
  cut: boolean;
}

/**
 * Something short that can be heard: air that the foot brake lets go; the button of the parking brake pushed in or pulled out; the air dryer, when the compressor stops; the lever of the gearbox; a gear that
 * goes in; the trailer that locks onto the plate or comes off it; a switch for lamps or wipers that the driver presses (the game tells of that one); and a sign that it breaks off, or a marker post of plastic
 * that it drives over.
 */
export type Noise = 'brakeAir' | 'parkingBrakeOff' | 'parkingBrakeOn' | 'airDryer' | 'lever' | 'gear' | 'coupled' | 'uncoupled' | 'switch' | 'sign' | 'post'
  /** Teeth that find each other: the transfer case or a locker. A rim that hits rock through the tyre, and a skid plate or an axle that comes down on it. The hook of the winch, put on or taken off. */
  | 'meshes' | 'rimHit' | 'bellyHit' | 'hook';

/**
 * A trailer, for auto-drive. Metres from the centre of mass of the vehicle that pulls it back to the kingpin; from there forward to its front wall, back to its end, and back to its axles; half of its width; and how
 * far it is turned to the right compared with that vehicle, radians.
 */
export interface Towed { readonly pin: number; readonly ahead: number; readonly behind: number; readonly base: number; readonly half: number; readonly turned: number }

/** What auto-drive has to know about a vehicle to steer it. */
export interface Handling {
  /**
   * Position of the steering wheel, -1 (left) to 1, that makes it follow a path of this curvature (1 / radius, positive to the
   * right) while its tyres have to pull sideways this hard, m/s^2. On a banked road that is less than the bend alone would ask.
   */
  steerFor(curvature: number, pull: number): number;
  /** Metres from the centre of mass back to its rear axle, and forward to its front bumper. */
  rearAxle: number;
  nose: number;
  /** And back to its own end; and half of its width. */
  tail: number;
  half: number;
  /** The tightest that it can turn, 1 / metres; how much that changes in a second at most, because the steering wheel takes its time; and how quickly it gets going on the flat, m/s^2. */
  sharpest: number;
  steers: number;
  pulls: number;
  /** The trailer, while it is on. Good until the next call. */
  towed(): Towed | null;
  /** Angle at which the rear tyres run in a bend, radians per m/s^2 of sideways pull. */
  rearSlip: number;
  /** Metres that it has to keep to the outside of a bend of this curvature, because its trailer cuts the corner. */
  wide(curvature: number): number;
  /** How fast it can be driven, and how gently it has to be. */
  manner: Manner;
}

/** Things a driver does besides steering and pedals. */
export type VehicleCommand = 'shiftUp' | 'shiftDown' | 'gearbox' | 'automatic' | 'stability' | 'antiLock' | 'engineBrake' | 'trailer'
  | OffroadCommand;
/** Those that only a 4x4 understands. */
export type OffroadCommand = 'driveMode' | 'lockers' | 'hillDescent' | 'tirePressure' | 'winch';
const OFFROAD = new Set<VehicleCommand>(['driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch'] satisfies OffroadCommand[]);
export const isOffroad = (what: VehicleCommand): what is OffroadCommand => OFFROAD.has(what);

/** What one mirror shows. */
export interface MirrorView {
  /** The middle of its glass if the model has none, in the vehicle's own frame. */
  at: THREE.Vector3;
  /** Width of the picture compared with its height. */
  shape: number;
  /** Which way it shows: radians to the left of straight behind, and down from level. */
  left: number;
  down: number;
  /** How much it shows from one side to the other, radians. */
  across: number;
  /**
   * Radius of the curve of the glass, metres, Infinity if it is flat. Then the picture is what the driver really sees in such glass: it is taken from
   * behind it, where his eyes seem to be. Without this number it is taken from the glass itself.
   */
  curve?: number;
  /** How many times wider its picture is than the settings for the graphics say, in pixels. 1 if it is not given. */
  detail?: number;
  /** Other pieces of glass in the model that show the same picture: `mirror_` and one of these names. */
  also?: readonly string[];
}

/** The mirrors of a vehicle. Their glass in the model is called `mirror_left` and so on: one on each side, and whatever it has besides. */
export type MirrorSet = Readonly<Record<'left' | 'right', MirrorView> & Partial<Record<'inside' | PanelName, MirrorView>>>;
export type MirrorName = keyof MirrorSet;
/** Those that the page can show too, in two housings: a flat one on each side, and a wide-angle one below it. */
export type PanelName = 'left' | 'right' | 'left_wide' | 'right_wide';

/** Metres behind something, metres above the road there, and how steeply a camera looks down from there, radians. */
export interface Hang { behind: number; above: number; down: number }

/** From where somebody looks at a vehicle: from the driver's seat, over the hood, or from anywhere else. */
export type Outlook = 'seat' | 'hood' | 'outside';

export interface VehicleViews {
  /** Camera mount points in the vehicle's own frame: +z forward, +y up, +x left, origin at the centre of mass. */
  hood: THREE.Vector3;
  /** How far the view over the hood tips down from straight ahead, radians. 0.045 if it is not given. */
  hoodDown?: number;
  /** The driver's eyes. Looking back they go to `back.at`, and the view turns so far to the left (to the right is negative) and down, radians. */
  driver: THREE.Vector3;
  back: { at: THREE.Vector3; turn: number; down: number };
  /** Point the chase camera looks at, and how far behind and above it sits. */
  chaseTarget: THREE.Vector3;
  chaseDistance: number;
  chaseHeight: number;
  /** Only for a vehicle that can pull a trailer: where that camera hangs behind the trailer, and what is added while it backs up. */
  chaseTrailer?: Hang & { backing: Hang };
  /** Mirrors that show what is behind it. */
  mirrors?: MirrorSet;
  /** Never more new pictures in them than this in one frame, whatever the picture quality allows. Without it only that counts. */
  mirrorsAtOnce?: number;
  /** Whether the page has to show them too, because one cannot do without them where its own cannot be seen: true for the truck, which has all four. */
  panels?: boolean;
  /** Where a camera stands to show it while the player chooses a vehicle, and what it looks at. Without this it hangs behind it, as on the road. */
  portrait?: { from: THREE.Vector3; aim: THREE.Vector3 };
}

export interface Vehicle {
  readonly name: string;
  /** Which engine one hears: src/config/engineSounds.ts. */
  readonly engineName: DrivenEngine;
  /** The driver sits in the open: rain, wind and daylight get in. */
  readonly open: boolean;
  /** Visible model. Lives in the scene, LOCAL coordinates, already smoothed between physics ticks. */
  readonly object: THREE.Object3D;
  readonly views: VehicleViews;
  /** How it turns, for auto-drive. */
  readonly handling: Handling;
  /** How far its steering wheel turns from the middle to the end stop, radians. A real steering wheel has to know that. */
  readonly steeringLock: number;
  /** How far it is turned now, radians to the right. */
  readonly steeringWheel: number;
  /** What the driver feels in it: for wheels that can push back. */
  readonly rim: Rim;
  readonly bodies: readonly VehicleBody[];
  /** Those that are joined: all of them, but not a trailer that has been left somewhere. */
  readonly joined: readonly VehicleBody[];
  /** Forward speed in m/s, negative in reverse. */
  readonly speed: number;
  readonly dash: Dash;
  readonly engineNote: Readonly<EngineNote>;
  /** What was to be heard since the last frame, and how strong it was, 0 to 1. The vehicle adds to it, and the game empties it when it has been heard. */
  readonly noises: { what: Noise; strength: number }[];
  /** Set by the game: lamps and wipers by game/Outdoors.ts, the turn signals by TurnSignals.ts, and the horn by whoever holds it. */
  readonly outside: Outside;
  /** The gauges on the dashboard of its model, or null if that has none. */
  readonly cockpit: Cockpit | null;
  /** The windows of its cabin and the wipers on them, or null if its model has none. */
  readonly glass: CabGlass | null;
  readonly tyres: readonly TyreContact[];
  /** Those of the bodies that are joined: on them it rolls. */
  readonly rolling: readonly TyreContact[];
  /** The steel under a 4x4, which is made to slide over rock: how hard it presses on the ground right now, N, and how fast it slides, m/s. That is no crash and no damage. */
  readonly steel?: { readonly force: number; readonly speed: number } | undefined;
  /** Number of wheels touching something. */
  readonly wheelsDown: number;
  /** True when it is lying on its side or roof. */
  readonly upset: boolean;
  /** Metres from its origin to its very end, with the trailer if that is on; and what `place` needs, which always brings the trailer. */
  readonly tail: number;
  readonly room: number;
  /** What the driver should know right now, such as how to get back under the trailer. */
  readonly hint: string | null;
  /** Loads, slip and the like for whoever tunes the numbers, as lines of text. Shown with the frame rate. */
  details(): string[];
  /** Returns what to tell the player, if anything. */
  command(what: VehicleCommand): string | null;
  /** One physics tick, called just before the physics world steps. */
  tick(dt: number, input: DriveInput): void;
  /**
   * Something that moves comes near, so it must not sleep: for the physics engine a sleeping body is a wall in the tick in which it is hit, and nobody works out
   * its wheels while it is pushed. Call it before every `tick` for as long as that is so.
   */
  disturb(): void;
  /** Called after each physics step, to remember where it was and is. */
  afterStep(): void;
  /** Moves the visible model to `alpha` (0..1) of the way between the last two ticks. */
  present(alpha: number, dt: number): void;
  /** Tells it who looks: from near by the cabin shows its details, and from the hood nothing of it is drawn unless one looks back through a window. */
  seenFrom(camera: THREE.PerspectiveCamera, from: Outlook): void;
  /**
   * Puts it down at rest (or rolling at `speed`), MAP coordinates. `heading` is clockwise from north. `behind` says where the road was
   * so many metres before that place: a trailer has to stand on it too. Without it the road is straight. With `turn` it stands exactly so as it has stood before, and `y` is the height of its middle.
   */
  place(x: number, y: number, z: number, heading: number, speed?: number, behind?: (metres: number) => { x: number; y: number; z: number }, turn?: THREE.Quaternion): void;
  /** Only a 4x4: gets it ready for a drive that begins here, in this drive mode, with open lockers and road pressure in its tires. */
  setUp?(drive: Drive): void;
  /** And whether its winch is on something, or would find something to hook on to. That takes a look around, so ask only now and then. */
  winchReaches?(): boolean;
  /** And whether a forgotten cable holds it back. */
  winchHolds?(): boolean;
  /** And whether its winch is hooked on to put it back onto its wheels, and has not let go yet. */
  winchRights?(): boolean;
  dispose(): void;
}
