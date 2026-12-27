/**
 * Headlights and windshield wipers. They look after themselves, as in any new car: lamps come on when it gets dark, and with fog and rain, as the law in
 * California wants it. On a dark road with nobody else on it the high beams come on too. The wipers go by the water that hits the windshield.
 *
 * The driver can switch all of it on or off with a key. That is forgotten as soon as lamps or wipers would do the same by themselves, and when a new drive
 * begins: or whoever has switched off the headlights in the fog would be without them in the next night.
 */
import type { Conditions } from '../conditions/Conditions';
import { WIPERS } from '../config/wipers';
import { SlowLight } from '../ui/steady';
import { pours } from '../vehicles/glassWater';
import { RainSensor } from '../vehicles/RainSensor';
import type { Vehicle } from '../vehicles/Vehicle';
import { Switch } from './Switch';

/** Lamps come on when it is darker than the first number, lux, and go off above the second: the rule for automatic lamps in Europe (UN Regulation 48). */
export const DARK = { on: 1000, off: 7000 };
/** And while one sees less far than 1,000 feet, or while it rains harder than so many mm per hour: the law of California. */
export const MIST = { on: 305, off: 400 };
export const DRIZZLE = 0.3;
/** Fog comes in patches. So the lamps wait until one has seen so little for a while, and longer until one has seen enough again, seconds. */
const WAITS = { on: 1.5, off: 8 };
/**
 * High beams come on above 25 mph and go off below 15 mph, as in common cars, m/s; and only when it is darker than so many lux: with a bright glow left in
 * the west one sees enough.
 */
const FAST = { on: 11.2, off: 6.7 };
const BLACK = { on: 2, off: 6 };
/** Which way a common windshield faces, for a vehicle whose model has none. */
const WINDSHIELD = { out: { y: 0.89, z: 0.45 } };
/** After a jump of time, weather or place all is right at once, without waiting. Fog follows such a jump one frame later, so that holds for so many frames. */
export const FRESH = 2;
/** Wipers that are switched on by hand rub on dry glass for so many seconds, which is three wipes, and then rest again. */
const RUBS = 3.5;

export type OutdoorKey = 'headlights' | 'highBeams' | 'wipers';
/** What this has to know of a vehicle. */
type Driven = Pick<Vehicle, 'outside' | 'speed' | 'glass' | 'dash'> & { readonly object: { readonly position: { readonly y: number } } };

class Automatic extends Switch {
  /** `keepsOff`: if the driver has switched it off it stays off, also while it would be off anyway. */
  constructor(private readonly keepsOff = false) { super(false); }
  get lit(): boolean { return this.on; }
  get wanted(): boolean { return this.useful; }
  set wanted(on: boolean) {
    this.useful = on;
    if (this.wish === on && (on || !this.keepsOff)) this.forget();
  }
}

export class Outdoors {
  private readonly lamps = new Automatic();
  private readonly wipers = new Automatic();
  /** They go off and on with every slow bend. Whoever does not want them says so only once, until there is daylight. */
  private readonly high = new Automatic(true);
  private readonly mist = new SlowLight(WAITS);
  private readonly sensor = new RainSensor();
  private dark = false;
  /** For how many seconds the wipers have been rubbing on dry glass. */
  private rubbed = 0;
  /** The count of the jumps of time and weather that this knows of, and the frames that are left of the last one. */
  private jumps = -1;
  private fresh = 0;

  /** Call once per frame. While the game stands still `dt` is 0. `alone` is false while somebody is ahead whom high beams would dazzle. */
  update(dt: number, conditions: Conditions, { object, speed, glass, dash, outside }: Driven, alone = true): void {
    const { lamps, wipers, high, mist, sensor } = this;
    const { now: { rain }, jumps } = conditions;
    const height = object.position.y;
    this.fresh = jumps !== this.jumps ? FRESH : Math.max(0, this.fresh - 1);
    this.jumps = jumps;
    const atOnce = this.fresh > 0;
    const lux = conditions.lux(height);
    this.dark = lux < (this.dark && !atOnce ? DARK.off : DARK.on);
    mist.update(rain > DRIZZLE || conditions.sight(height) < (mist.lit && !atOnce ? MIST.off : MIST.on), dt, atOnce);
    lamps.wanted = this.dark || mist.lit;
    if (!lamps.lit) high.forget(); // by day nobody remembers that they were on
    const [fast, black] = high.wanted ? [FAST.off, BLACK.off] : [FAST.on, BLACK.on];
    high.wanted = lamps.lit && alone && !mist.lit && speed > fast && lux < black;
    outside.headlights = !lamps.lit ? 'off' : high.lit ? 'high' : 'low';

    const { water } = WIPERS[dash.truck ? 'truck' : 'car'];
    const right = sensor.update(dt, pours(glass?.pane('front') ?? WINDSHIELD, rain, speed), water, atOnce);
    wipers.wanted = right > 0;
    this.rubbed = wipers.lit && !right ? this.rubbed + dt : 0;
    if (this.rubbed > RUBS) wipers.forget();
    outside.wipers = !wipers.lit ? 0 : right || 2;
  }

  /** The driver presses a key. Gives what to tell the player. */
  press(key: OutdoorKey): string {
    const { lamps, wipers, high } = this;
    if (key === 'wipers') return !wipers.press() ? 'Wipers off' : wipers.wanted ? 'Wipers on' : 'No rain: just three wipes';
    if (key === 'headlights') return lamps.press() ? 'Headlights on' : 'Headlights off';
    if (!lamps.lit) lamps.press();
    return high.press() ? 'High beams on' : 'High beams off';
  }

  /** A new drive begins: the driver has not touched anything yet, and all is right for this place at once. */
  begin(): void {
    for (const one of [this.lamps, this.wipers, this.high]) one.forget();
    this.jumps = -1;
  }
}
