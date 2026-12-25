/** When the gear lights up for whoever shifts by hand: time for the next one. One rule for the screen and for the dashboards. */
import type { Dash } from '../vehicles/Vehicle';
import { latch } from './steady';

/** At this share of the red line it comes on, and below the second one it goes out. */
const LEVEL = { on: 0.9, off: 0.86 };

/** `lit` is whether it was lit so far. */
export const timeToShift = ({ selector, rpm, redline }: Dash, lit: boolean): boolean => selector === 'M' && latch(rpm / redline, lit, LEVEL);
