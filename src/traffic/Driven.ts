/** A vehicle or a trailer that traffic moves: all that others see of it, and where it is on the road. */
import { Quaternion, Vector3 } from 'three';
import { TRAFFIC_MODELS, type TrafficModel, type TrafficModelId } from '../config/trafficModels';
import type { Signal } from '../vehicles/Vehicle';
import type { TrafficVehicle } from './types';

/** The number of the last vehicle that has come on this visit to the page. */
let numbers = 0;

export abstract class Driven implements TrafficVehicle {
  readonly id = ++numbers;
  readonly kind: TrafficModel;
  /** Of its wheels, metres. With nothing at all nobody could say how fast they turn. */
  readonly radius: number;
  abstract readonly pulledBy: Driven | null;
  abstract readonly way: 1 | -1;
  occupied = true;
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  readonly velocity = new Vector3();
  speed = 0;
  spin = 0;
  steer = 0;
  roll = 0;
  pitch = 0;
  twist = 0;
  brake = false;
  reverse = false;
  signal: Signal = 'off';
  flash = false;
  lights: TrafficVehicle['lights'] = 'off';
  horn = false;
  rpm = 0;
  load = 0;
  presence = 0;
  /** Of the origin of its model: metres along the route, and to the right of the centreline as seen along it. */
  s = 0;
  d = 0;
  /** Its driver moves it along the road; after a blow the physics engine does, until the driver has it under control again. */
  held: 'driver' | 'physics' = 'driver';

  constructor(readonly model: TrafficModelId, readonly paint: number, readonly plate: number) {
    this.kind = TRAFFIC_MODELS[model];
    this.radius = Math.max(this.kind.wheel.radius, 0.05);
  }
}
