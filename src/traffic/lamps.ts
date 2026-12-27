/** The lamps of a vehicle: when headlights come on, who dims them for whom, and how turn signals flash. */
import type { Driver } from './Driver';
import { approaches, nobodyNear } from './gaps';
import type { Highway } from './Highway';
import type { Surroundings } from './Surroundings';

/** High beams are used above this speed, m/s, when nobody comes from the front within the first distance, metres, and nobody drives ahead within the second. */
const HIGH = { from: 11, oncoming: 170, ahead: 110 };
/** The driver waits so many seconds before switching them on again. */
const PATIENT = 2.5;
/** Flashing the high beams at somebody: so many flashes a second. */
const BLINKS = 2.5;
/** The other one has to be at least so far away for that, metres. */
const NEAR = 40;

/** It has been as bright or as dark as this for long: whoever needs lamps has noticed. */
export function noticed(c: Driver, around: Surroundings): void {
  c.lampsFor = around.lamps ? c.me.lampsAfter : 0;
}

/** Ten times a second. */
export function headlights(c: Driver, road: Highway, around: Surroundings, dt: number): void {
  const { me } = c;
  c.lampsFor = around.lamps ? Math.min(c.lampsFor + dt, me.lampsAfter) : Math.max(c.lampsFor - dt, 0);
  const lit = c.lampsFor >= me.lampsAfter || (c.lights !== 'off' && c.lights !== 'day' && c.lampsFor > 0);
  c.flashes = Math.max(0, c.flashes - dt);
  if (!c.occupied || (c.task === 'stand' && !c.starts)) c.lights = 'off';
  else if (c.flashes > 0 && (c.flashes * BLINKS) % 1 > 0.5) c.lights = 'high';
  else if (!lit) c.lights = me.dayLamps || c.kind.drives === 'motorcycle' ? 'day' : 'off';
  else {
    const alone = me.highBeams && around.dark && !around.murky && c.speed > HIGH.from && nobodyNear(road, c, HIGH.oncoming, HIGH.ahead);
    c.aloneFor = alone ? c.aloneFor + dt : 0;
    c.lights = c.aloneFor > PATIENT ? 'high' : 'low';
  }
}

/** Somebody comes towards him with the high beams on: he flashes his own at each of them, if he is one of those who do that, and in his own way. */
export function complain(c: Driver, road: Highway): void {
  const { complains } = c.me;
  if (!complains) return;
  const near = approaches(road, c, NEAR, complains.at);
  if (near && !c.blinded) c.flashes = complains.flashes / BLINKS;
  c.blinded = near;
}

/** Once per frame: turn signals and hazard lights. The first flash comes at once. */
export function signals(c: Driver, dt: number): void {
  if (c.signal === 'off') {
    c.beat = 0;
    c.flash = false;
  } else {
    c.flash = c.beat < 0.5;
    c.beat = (c.beat + (dt * c.me.flashes) / 60) % 1;
  }
}
