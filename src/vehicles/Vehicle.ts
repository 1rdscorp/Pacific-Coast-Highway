/** What the game, cameras and HUD need from any vehicle: the stand-in car now, the sedan and truck later. */
import type * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import type { FloatingOrigin } from '../core/origin';
import type { DriveInput } from '../input/Input';
import type { Ground } from '../map/Ground';
import type { Handling } from './steering';

/** What a vehicle needs from the game. It outlives the scenery, which is rebuilt when the picture quality changes. */
export interface VehicleContext {
  scene: THREE.Scene;
  origin: FloatingOrigin;
  ground: Ground;
  models: ModelLibrary;
}

/** One rigid part of a vehicle: the car, or a tractor and its trailer. `restHeight` is that of `object` when it stands on its wheels. */
export interface VehicleBody { object: THREE.Object3D; width: number; length: number; restHeight: number }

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
  /** "P", "R", "N", "D" or a gear number. */
  readonly gear: string;
  /** Number of wheels touching something. */
  readonly wheelsDown: number;
  /** True when it is lying on its side or roof. */
  readonly upset: boolean;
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
