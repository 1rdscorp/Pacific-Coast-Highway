/**
 * What a vehicle looks and sounds like that has been hit and is not driven along the road any more: its brake lamps, its hazard lights, its wheels that still roll, the engine that has stalled, and the
 * empty saddle of a motorcycle.
 */
import { Vector3 } from 'three';
import { TRAFFIC } from '../config/traffic';
import { TRAFFIC_MODELS } from '../config/trafficModels';
import { damp } from '../core/math';
import type { TrafficBody } from '../physics/TrafficBody';
import type { Driven } from '../traffic/Traffic';

/** The driver needs so many seconds until the hazard lights are on. */
const HAZARDS = 1.6;
/** A blow that changes the speed by more than this stalls the engine, m/s. Otherwise the driver switches it off after so many seconds. */
const STALLS = 5;
const SWITCHED_OFF = 12;
const IDLE_RPM = 750;
/** Half-lives, seconds: of the lean that it had on its path and of a movement of the steering wheel, and of an engine that dies. */
const SETTLES = 0.15;
const DIES = 0.25;
/** Below this pedal its brake lamps are off. */
const LIT = 0.03;

/** Once per frame, after its place has been filled in. `seconds`: since it was hit. */
export function lookOffPath(v: Driven, body: TrafficBody, seconds: number, dt: number): void {
  if (v.kind.drives === 'motorcycle') v.occupied = false; // whoever falls is not in the saddle any more
  v.velocity.copy(body.velocity);
  v.speed = body.state === 'loose' ? body.velocity.dot(ahead.set(0, 0, 1).applyQuaternion(body.turn)) : 0;
  v.spin += (v.speed * dt) / TRAFFIC_MODELS[v.model].wheel.radius;
  const rest = 1 - damp(SETTLES, dt);
  v.roll *= rest;
  v.pitch *= rest;
  v.steer += (body.steer - v.steer) * (1 - rest);
  v.brake = body.pedal > LIT;
  v.reverse = v.horn = false;
  v.load = 0;
  const { perMinute: [slow, fast] } = TRAFFIC.signal;
  const flashes = seconds * ((slow + (v.id % 8) * ((fast - slow) / 8)) / 60);
  v.signal = seconds > HAZARDS ? 'both' : 'off';
  v.flash = v.signal === 'both' && flashes % 1 < 0.5;
  if (!v.rpm) return;
  const runs = body.damage < STALLS && seconds < SWITCHED_OFF;
  v.rpm += ((runs ? IDLE_RPM : 0) - v.rpm) * damp(DIES, dt);
  if (!runs && v.rpm < 60) v.rpm = 0;
}

const ahead = new Vector3();
