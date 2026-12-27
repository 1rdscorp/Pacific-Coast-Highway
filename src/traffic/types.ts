/** What the rest of the game sees of traffic: the picture, the sound, the map, auto-drive. Whoever moves the vehicles fills this once per frame; nobody else writes to it. */
import type { Quaternion, Vector3 } from 'three';
import type { TrafficModelId } from '../config/trafficModels';
import type { Signal } from '../vehicles/Vehicle';

/** No more vehicles than this are there at the same time, trailers too, whatever the settings say: the picture has room for them (draw/trafficPage.ts), and nobody drives around whom one would not see. */
export const MOST_VEHICLES = 100;

export interface TrafficVehicle {
  /** Its number. No two vehicles of one visit to the page have the same. */
  readonly id: number;
  readonly model: TrafficModelId;
  /** Colour of its paint, and the number that its license plate and everything else that differs from one to the next goes by. */
  readonly paint: number;
  readonly plate: number;
  /** The vehicle that pulls it, for a trailer. */
  readonly pulledBy: TrafficVehicle | null;
  /** Somebody sits in it. Those who look at the view have got out. */
  readonly occupied: boolean;

  /** MAP coordinates of the origin of its model (trafficModels.ts) and which way it is turned, smoothed between two ticks of the physics. After a crash it can lie anywhere. */
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  /** Map directions, m/s, and along its own nose: negative when it rolls back. */
  readonly velocity: Vector3;
  readonly speed: number;
  /** Radians: how far its wheels have turned since it came, how far the front ones are steered to the left, and how the body stands on its springs: `roll` to the right, `pitch` with the nose down. */
  readonly spin: number;
  readonly steer: number;
  readonly roll: number;
  readonly pitch: number;
  /**
   * How the ground is twisted under it, for a vehicle with a wheel at each corner: so many radians more for every metre further to the front it falls to the right. The body stands on it as on level ground,
   * and each wheel goes down to it or up on its springs.
   */
  readonly twist: number;

  readonly brake: boolean;
  readonly reverse: boolean;
  readonly signal: Signal;
  /** Its turn signals are lit at this moment. */
  readonly flash: boolean;
  readonly lights: 'off' | 'day' | 'low' | 'high';
  readonly horn: boolean;
  /** For the sound of its engine: 0 when it is switched off, and how hard it works, -1 to 1 (EngineNote in Vehicle.ts). */
  readonly rpm: number;
  readonly load: number;
  /** 1 when it is there; between 0 and 1 while it comes or goes in a place where that can be seen. */
  readonly presence: number;
}

/** Something that is in the way of traffic, or of auto-drive: how far ahead its near end is, metres, and how it moves along the road in the direction in which one looks, m/s. */
export interface Ahead {
  gap: number;
  speed: number;
  /** m/s^2, below 0 while it brakes. */
  acceleration: number;
}

/**
 * How auto-drive means to get into its lane from beside it, step by step from this moment on: for each piece of the vehicle, which has so many `parts`, from where to where along the route and across it that
 * takes up the road (at step * parts, and one more for each piece), metres as in an `Obstacle`, and how fast it is then along the route and to the right, m/s. From step `settled` on all of it is in the lane.
 */
export interface Plan {
  /** Seconds from one step to the next. */
  readonly step: number;
  readonly steps: number;
  readonly settled: number;
  readonly parts: number;
  readonly from: ArrayLike<number>;
  readonly to: ArrayLike<number>;
  readonly left: ArrayLike<number>;
  readonly right: ArrayLike<number>;
  readonly speed: ArrayLike<number>;
  readonly across: ArrayLike<number>;
}

/** Whether there is room for that: the road is empty; or whoever is there will not be in the way; or somebody will be, for the moment; or something that stays there is. */
export type Room = 'nobody' | 'free' | 'wait' | 'blocked';
