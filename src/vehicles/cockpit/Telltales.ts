/**
 * The warning lamps on a display, in a row. A lamp takes the first free place and keeps it while others come and go. Once all of them have been calm for
 * a moment they move up, so that what stands beside them gets its room back.
 */
import { LAMP_NAMES, LAMPS, LEAST_LIT } from '../../ui/lamps';
import { Afterglow } from '../../ui/steady';
import type { Lamp } from '../Vehicle';
import { INK, symbol, type Pen } from './pen';

/** The symbols fill a square of so many units. */
const UNITS = 32;
/** As on the screen: stability control blinks so often, seconds, and two lamps are red. */
const BLINK = 0.36;
/** Lamps move up when nothing has changed for so many seconds. */
const CALM = 1;
const RED: readonly Lamp[] = ['parkingBrake', 'lowAir'];

export class Telltales {
  private readonly glow = LAMP_NAMES.map((name) => ({ name, light: new Afterglow(LEAST_LIT[name] ?? 0) }));
  private readonly row: (Lamp | null)[] = LAMP_NAMES.map(() => null);
  private clock = 0;
  /** For so many seconds no lamp has come on or gone out. */
  private calm = 0;

  /** `said` is a lamp whose message stands beside them in words. It leaves its place to the others. */
  update(dt: number, lamps: Record<Lamp, boolean>, said?: Lamp): void {
    this.clock = (this.clock + dt) % BLINK;
    this.calm += dt;
    for (const { name, light } of this.glow) {
      const at = this.row.indexOf(name);
      const lit = light.update(lamps[name], dt) && name !== said;
      if (lit && at < 0) this.row[this.row.indexOf(null)] = name;
      else if (!lit && at >= 0) this.row[at] = null;
      else continue;
      this.calm = 0;
    }
    if (this.calm > CALM) this.row.sort((a, b) => Number(!a) - Number(!b)); // free places go to the end, and the lamps stay in their order
  }

  private get dark(): boolean {
    return this.clock > BLINK / 2;
  }

  /** So many places, from the left, are in use. */
  get places(): number {
    return this.row.findLastIndex((name) => name !== null) + 1;
  }

  looks(): string {
    return this.row.map((name) => (name === 'stability' && this.dark ? '-' : name ?? '')).join(',');
  }

  /** Each is `size` wide and high. The first one stands round x, y, the next one `step` further to the right. */
  draw(pen: Pen, x: number, y: number, size: number, step: number): void {
    this.row.forEach((name, place) => {
      if (!name || (name === 'stability' && this.dark)) return;
      symbol(pen, LAMPS[name].symbol, x + place * step - size / 2, y - size / 2, size / UNITS, RED.includes(name) ? INK.red : INK.yellow);
    });
  }
}
