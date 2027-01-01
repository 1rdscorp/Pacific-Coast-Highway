/**
 * How much water a tyre throws up on a wet road, and what becomes of it: a fine mist that hangs behind the vehicle, and in a puddle sheets of water to both
 * sides. The numbers to tune are in this file; how much water there is stands in config/physics.ts, because it also slows the wheels down.
 *
 * A tyre pushes away what it runs over: its width times the depth of the water times its speed. Most of that falls down again at once. What tears the rest into
 * a mist is the wind of the vehicle, so there is next to none in town, and a wall of it behind a truck on the highway. How high and how long it gets follows
 * studies of spray behind trucks (FHWA 2012, SWOV R-85-5) as far as they go.
 */
import { PHYSICS } from '../config/physics';
import { clamp, smoothstep } from '../core/math';
import type { TyreContact } from '../vehicles/Vehicle';
import { isLoose, wades } from './tyreRules';

/** Mist begins at the first speed and is all there from the second on, m/s: 20 and 45 mph behind a car, a little less behind a truck. */
const MISTY = { car: [9, 20], truck: [7.5, 17] } as const;
/** So many litres a second make as much mist as a car's tyre does on a wet road at 55 mph. */
const USUAL = 1.4;
/** More than this many times that much makes no more. */
const MOST = 3;
/** Water that stands so deep, millimetres, is thrown aside in sheets, and from so many m/s on. */
const SHEETS = { deep: [0.8, 3], fast: [5, 12] } as const;

/** In a creek it is pushed aside from walking pace on, and the whole fan is there at the second speed, m/s: what one sees is the wave that a tyre pushes ahead of it, and not what the tread flings off. */
const WADING = [1, 3.6] as const;

/** Litres of water that a tyre, or a pair of them, pushes away in a second. On a wet road without puddles that is what stands between the stones of the asphalt, and on loose ground it runs away. */
export function thrown(t: TyreContact): number {
  const { touching, wet = 0, water = 0, width, dual, speed, surface } = t;
  if (!touching || (isLoose(surface) && !wades(t))) return 0;
  return width * (dual ? 2 : 1) * (PHYSICS.water.layer * wet + water) * speed;
}

/** How thick the mist behind a tyre is: 1 behind a car's tyre at 55 mph on a wet road without puddles. */
export function mist(t: TyreContact): number {
  const [from, to] = MISTY[t.dual ? 'truck' : 'car'];
  return Math.min(MOST, (thrown(t) / USUAL) ** 0.7 * smoothstep(from, to, t.speed));
}

/** How strong the sheets of water are that a tyre throws to its sides, 0 to 1. */
export function sheets(t: TyreContact): number {
  if (!thrown(t)) return 0;
  const [from, to] = wades(t) ? WADING : SHEETS.fast;
  return smoothstep(...SHEETS.deep, t.water ?? 0) * smoothstep(from, to, t.speed) * clamp((t.water ?? 0) / 3, 0.4, 1);
}

type Range = readonly [number, number];
/**
 * What a puff of mist does behind a car and behind a pair of a truck's tyres: its width at first and at last, metres, for how many seconds it hangs in the air,
 * how dense it is, with what share of the speed of the tyre it is dragged along at first, and how fast it rises at 55 mph, m/s.
 */
export interface Mist { width: Range; seconds: Range; opacity: number; dragged: number; rises: Range; perMetre: number }
export const MIST: Record<'car' | 'truck', Mist> = {
  car: { width: [0.6, 2.3], seconds: [0.7, 1.35], opacity: 0.16, dragged: 0.42, rises: [0.35, 1.5], perMetre: 0.9 },
  truck: { width: [1.2, 6.2], seconds: [1.7, 4.6], opacity: 0.15, dragged: 0.5, rises: [0.5, 2.9], perMetre: 0.55 },
};
/** The wheels behind others run in a track that these have cleared: they throw up this share. */
export const BEHIND = 0.65;
