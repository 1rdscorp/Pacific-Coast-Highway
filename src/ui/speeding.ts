/**
 * When a driver is too fast. By this one rule the speed on the screen, the speed limit sign beside it and the speed on the display of the car turn
 * yellow together. That is all: nothing blinks, and nothing is said.
 */
import { latch } from './steady';

/** So far over the limit, mph, and until it is less than the second number. At a limit of 55 the speed turns yellow at 59 and white again at 57. */
const OVER = { on: 3.5, off: 2.5 };

/** `before` is whether he was too fast so far. */
export const tooFast = (mph: number, limitMph: number, before: boolean): boolean => latch(mph - limitMph, before, OVER);
