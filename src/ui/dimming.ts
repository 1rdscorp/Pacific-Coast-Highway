/** How far the signs on the screen dim when it gets dark outside. White plates would dazzle at night, in front of a dark road and often in a dark room. */
import { clamp } from '../core/math';

/** They begin to when there is less light than the first of these, lux: half an hour before sunset. At the second one, ten minutes after it, they are as dim as they get. */
const LUX = { evening: 3000, night: 120 };
/** They dim in so many steps, which nobody sees, because the page is not to be touched all the time. */
const STEPS = 20;

/** 0 by day, 1 at night. */
export const dimming = (lux: number): number =>
  Math.round(clamp(Math.log(LUX.evening / Math.max(lux, 1e-6)) / Math.log(LUX.evening / LUX.night), 0, 1) * STEPS) / STEPS;
