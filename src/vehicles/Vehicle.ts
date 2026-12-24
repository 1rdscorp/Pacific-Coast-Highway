/** What the game, cameras, display and effects need from any vehicle: the car now, the truck in Stage 3. */
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import type { FloatingOrigin } from '../core/origin';
import type { DriveInput } from '../input/Input';
import type { Ground } from '../map/Ground';
import type { Surface } from '../map/types';

/** What a vehicle needs from the game. It outlives the scenery, which is rebuilt when the picture quality changes. */
export interface VehicleContext {
  scene: THREE.Scene;
  origin: FloatingOrigin;
  ground: Ground;
  models: ModelLibrary;
}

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
}

/** What one tyre does to the ground, for marks, dust and later sound. MAP coordinates. */
export interface TyreContact {
  /** False while the wheel is in the air; the rest then means nothing. */
  touching: boolean;
  /** Middle of the contact patch, and which way is up there. */
  x: number; y: number; z: number;
  nx: number; ny: number; nz: number;
  surface: Surface;
  /** Tread width, metres. */
  width: number;
  /** How hard it presses on the ground, newtons. */
  load: number;
  /** Speed of the wheel over the ground, m/s. */
  speed: number;
  /** Speed at which the rubber slides over the ground, m/s: near 0 while it grips, `speed` when the wheel is locked. */
  slide: number;
}

export type Lamp = 'parkingBrake' | 'abs' | 'stability' | 'stabilityOff';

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
  /** Warning lamps that are lit. `abs` and `stability` are lit while they are working. */
  lamps: Record<Lamp, boolean>;
}

/** What auto-drive has to know about a vehicle to steer it. */
export interface Handling {
  /**
   * Position of the steering wheel, -1 (left) to 1, that makes it follow a path of this curvature (1 / radius, positive to the
   * right) while its tyres have to pull sideways this hard, m/s^2. On a banked road that is less than the bend alone would ask.
   */
  steerFor(curvature: number, pull: number): number;
  /** Metres from the centre of mass back to its rear axle. */
  rearAxle: number;
  /** Angle at which the rear tyres run in a bend, radians per m/s^2 of sideways pull. */
  rearSlip: number;
}

/** Things a driver does besides steering and pedals. */
export type VehicleCommand = 'shiftUp' | 'shiftDown' | 'gearbox' | 'automatic' | 'stability';

export interface VehicleViews {
  /** Camera mount points in the vehicle's own frame: +z forward, +y up, +x left, origin at the centre of mass. */
  hood: THREE.Vector3;
  driver: THREE.Vector3;
  /** Point the chase camera looks at, and how far behind and above it sits. */
  chaseTarget: THREE.Vector3;
  chaseDistance: number;
  chaseHeight: number;
}

export interface Vehicle {
  readonly name: string;
  /** Visible model. Lives in the scene, LOCAL coordinates, already smoothed between physics ticks. */
  readonly object: THREE.Object3D;
  readonly views: VehicleViews;
  /** How it turns, for auto-drive. */
  readonly handling: Handling;
  readonly bodies: readonly VehicleBody[];
  /** Forward speed in m/s, negative in reverse. */
  readonly speed: number;
  readonly dash: Dash;
  readonly tyres: readonly TyreContact[];
  /** Number of wheels touching something. */
  readonly wheelsDown: number;
  /** True when it is lying on its side or roof. */
  readonly upset: boolean;
  /** Loads, slip and the like for whoever tunes the numbers, as lines of text. Shown with the frame rate. */
  details(): string[];
  /** Returns what to tell the player, if anything. */
  command(what: VehicleCommand): string | null;
  /** One physics tick, called just before the physics world steps. */
  tick(dt: number, input: DriveInput): void;
  /** Called after each physics step, to remember where it was and is. */
  afterStep(): void;
  /** Moves the visible model to `alpha` (0..1) of the way between the last two ticks. */
  present(alpha: number, dt: number): void;
  /** Puts it down at rest (or rolling at `speed`), MAP coordinates. `heading` is clockwise from north. */
  place(x: number, y: number, z: number, heading: number, speed?: number): void;
  dispose(): void;
}
