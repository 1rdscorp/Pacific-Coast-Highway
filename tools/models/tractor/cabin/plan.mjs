// Where things are inside the cab. Metres from the front axle, as in ../plan.mjs: x to the left, y above the road, z ahead.
import { facing } from './shapes.mjs';

/** The driver's eyes, as `views.driver` in src/config/physics.ts has them (there z is measured from the kingpin). */
export const EYE = [0.6, 2.45, -1.26];
/** Middle of the steering wheel, how far its axis is tilted from level (radians), and its radius up to the middle of the rim. */
export const STEERING = { at: [0.6, 2.03, -0.855], tilt: 0.68, radius: 0.23 };

/** Panel with the gauges, seen by the driver through the steering wheel. */
export const CLUSTER = facing([0.6, 2.04, -0.605], { lean: 0.36 });
/** The middle of the dashboard turns towards the driver: screen, switches, brake knobs. */
export const CENTRE = facing([0.128, 1.885, -0.732], { turn: 0.50, lean: 0.24 });

/** The driver sits this far from the middle, the passenger too. */
export const SEAT = 0.6;
export const FLOOR = 1.19;
/** Here ends the cab and begins the sleeper: there hangs the curtain. */
export const BACK = -2.0;
