/**
 * The dials on the dashboards of the car and the truck. Every needle in a model is an object with one of these names. In the model it
 * points at the beginning of its scale, and the game turns it from there. If you make a dashboard of your own, make these numbers fit its dials.
 * On the dials that come with the game half of `turns` lies on each side of straight up. docs/MODELS.md has more about them.
 */
export interface Gauge {
  /** The readings at the beginning and at the end of the scale. */
  from: number;
  to: number;
  /** How far the needle turns from one to the other, degrees, clockwise as the driver sees it. */
  turns: number;
  /** Seconds in which it gets half way to a new reading. */
  lag: number;
}

export type Needle =
  | 'needle_speed' // miles per hour
  | 'needle_revs' // turns of the engine per minute
  | 'needle_fuel' // from 0, empty, to 1, full
  | 'needle_coolant' // degrees Fahrenheit
  | 'needle_oil' // oil pressure, psi
  | 'needle_boost' // pressure from the turbocharger, psi
  | 'needle_air_front' // air in the tanks of the front brakes, psi
  | 'needle_air_rear' // and of the rear brakes
  | 'needle_braking'; // air that the pedal sends to the brakes, psi

/** One set for each dashboard. */
export type GaugeSet = 'car' | 'supercar' | 'suv' | 'open4x4' | 'truck';

export const GAUGES: Record<GaugeSet, Partial<Record<Needle, Gauge>>> = {
  car: {
    needle_speed: { from: 0, to: 140, turns: 252, lag: 0.08 },
    needle_revs: { from: 0, to: 8000, turns: 252, lag: 0.05 },
    needle_fuel: { from: 0, to: 1, turns: 90, lag: 0.6 },
    needle_coolant: { from: 120, to: 270, turns: 90, lag: 0.6 },
  },
  supercar: {
    needle_speed: { from: 0, to: 240, turns: 252, lag: 0.08 },
    needle_revs: { from: 0, to: 9000, turns: 252, lag: 0.04 },
    needle_fuel: { from: 0, to: 1, turns: 90, lag: 0.6 },
    needle_coolant: { from: 120, to: 270, turns: 90, lag: 0.6 },
    needle_oil: { from: 0, to: 120, turns: 90, lag: 0.3 },
  },
  suv: {
    needle_speed: { from: 0, to: 120, turns: 252, lag: 0.08 },
    needle_revs: { from: 0, to: 7000, turns: 252, lag: 0.05 },
    needle_fuel: { from: 0, to: 1, turns: 90, lag: 0.6 },
    needle_coolant: { from: 120, to: 270, turns: 90, lag: 0.6 },
  },
  open4x4: {
    needle_speed: { from: 0, to: 120, turns: 252, lag: 0.08 },
    needle_revs: { from: 0, to: 8000, turns: 252, lag: 0.05 },
    needle_fuel: { from: 0, to: 1, turns: 90, lag: 0.6 },
    needle_coolant: { from: 120, to: 270, turns: 90, lag: 0.6 },
  },
  truck: {
    needle_speed: { from: 0, to: 85, turns: 250, lag: 0.1 },
    needle_revs: { from: 0, to: 2500, turns: 250, lag: 0.07 },
    needle_fuel: { from: 0, to: 1, turns: 240, lag: 0.6 },
    needle_coolant: { from: 100, to: 250, turns: 240, lag: 0.6 },
    needle_oil: { from: 0, to: 100, turns: 240, lag: 0.3 },
    needle_boost: { from: 0, to: 40, turns: 240, lag: 0.2 },
    needle_air_front: { from: 0, to: 150, turns: 240, lag: 0.2 },
    needle_air_rear: { from: 0, to: 150, turns: 240, lag: 0.2 },
    needle_braking: { from: 0, to: 150, turns: 240, lag: 0.1 },
  },
};
