/** Which lamps of a vehicle of traffic are lit at this moment. */
import { TRAFFIC_MODELS } from '../../config/trafficModels';
import { DAYTIME } from '../../vehicles/BodyLamps';
import type { TrafficVehicle } from '../types';
import { LAMP } from './trafficShape';

/** Numbers in a list of all kinds of lamps (LAMP in trafficShape.ts). The first one is not used. */
export const KINDS = 10;
/** Lamps do not come on or go out in no time, seconds. */
const FADES = 0.05;
const wanted = new Float32Array(KINDS);

/** Brings `lit`, 0 to 1 for each kind, nearer to what the driver has switched on. After no time at all, `dt` Infinity, it is there. */
export function switchLamps(lit: Float32Array, { model, lights, brake, reverse, signal, flash }: TrafficVehicle, dt: number): void {
  const on = Number(lights === 'low' || lights === 'high');
  const left = signal === 'left' || signal === 'both';
  const right = signal === 'right' || signal === 'both';
  // at the back of many American vehicles the brake lamp itself flashes, and the one on the other side goes on telling that the brakes are on
  const red = !!TRAFFIC_MODELS[model].redSignals;
  wanted[LAMP.headlight] = on || (lights === 'day' ? DAYTIME : 0);
  wanted[LAMP.taillight] = wanted[LAMP.markerlight] = on;
  wanted[LAMP.brakeLeft] = Number(red && left ? flash : brake);
  wanted[LAMP.brakeRight] = Number(red && right ? flash : brake);
  wanted[LAMP.brakeMiddle] = Number(brake);
  wanted[LAMP.reverselight] = Number(reverse);
  wanted[LAMP.signalLeft] = Number(left && flash);
  wanted[LAMP.signalRight] = Number(right && flash);
  const most = dt / FADES;
  for (let k = 1; k < KINDS; k++) lit[k]! += Math.max(-most, Math.min(most, wanted[k]! - lit[k]!));
}
