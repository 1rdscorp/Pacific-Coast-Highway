/** What everything that sounds is told once per frame, and what it has to be able to do. */
import type { CameraMode } from '../cameras/CameraRig';
import type { Conditions } from '../conditions/Conditions';
import type { MapSection } from '../map/MapSection';
import type { Crash, Struck } from '../physics/Crashes';
import type { OtherBlow } from '../physics/OtherBlows';
import type { TrafficVehicle } from '../traffic/types';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Desk } from './Desk';
import type { Ear } from './hearing';

/** What there is to hear, and from where. Places are MAP coordinates, metres; speeds are m/s. */
export interface Heard {
  view: CameraMode;
  /** 1 in a closed cabin, 0 in the open, and between them over the hood and with the head out of the window. */
  enclosed: number;
  /** 1 where the driver sits, 0 outside, and between them over the hood: so much of the vehicle itself is heard as the driver hears it. In a closed cabin that is the same as `enclosed`. */
  aboard: number;
  /** The camera: where it is, how it moves, and which way is right, one metre long. */
  ear: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rightX: number; rightZ: number };
  section: MapSection;
  conditions: Conditions;
  /** The player's vehicle, and how far the ears are from it. */
  vehicle: Vehicle;
  away: number;
  /** Its centre of mass, which way it points, one metre long, and how it moves. */
  body: { x: number; y: number; z: number; aheadX: number; aheadY: number; aheadZ: number; vx: number; vy: number; vz: number };
  traffic: readonly TrafficVehicle[];
  /** Blows since the last frame, and how hard the bodywork is pressed against something (N) while it slides along that (m/s), and what that is. */
  crashes: readonly Crash[];
  scraping: { force: number; speed: number; what: Struck };
  /** Blows among the traffic since the last frame, without the player. */
  otherBlows: readonly OtherBlow[];
}

/** One kind of thing that sounds: the engine, the tyres, the sea... */
export interface Voice {
  /** Done when it can sound, if that takes time. The game does not wait for it, but a script that writes the sound into a file does. */
  readonly ready?: Promise<unknown>;
  /**
   * Works out what of it reaches the ears now. Gives its loudness there, dBA, as part of all that lasts; -Infinity if there is nothing. Short sounds such as a click or the horn are left out of that sum,
   * or they would turn themselves down.
   */
  listen(heard: Heard, dt: number): number;
  /** Sets its nodes. `ear` makes gains of dBA, and `total` is the loudness of all voices together, dBA. */
  sound(ear: Ear, total: number): void;
  dispose(): void;
}

/** Recordings that a voice needs: names from public/sounds/sounds.json. */
export interface Recordings {
  /** Null while it has not arrived, or if it could not be loaded: then that voice stays silent, and the game goes on. */
  get(name: string): AudioBuffer | null;
}

export interface VoiceContext { desk: Desk; recordings: Recordings }
