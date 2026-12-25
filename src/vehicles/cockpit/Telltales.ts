/** The warning lamps on a display, in a row. A lamp takes the first free place and keeps it until it goes out, so none ever moves while it is lit. */
import { LAMP_NAMES, LAMPS } from '../../ui/lamps';
import { Afterglow } from '../../ui/steady';
import type { Lamp } from '../Vehicle';
import { INK, symbol, type Pen } from './pen';

/** The symbols fill a square of so many units. */
const UNITS = 32;
/** As on the plates of the screen: what works for an instant only is shown for so many seconds, stability control blinks so often, and two lamps are red. */
const LEAST: Partial<Record<Lamp, number>> = { abs: 0.72, stability: 0.72 };
const BLINK = 0.36;
const RED: readonly Lamp[] = ['parkingBrake', 'lowAir'];

export class Telltales {
  private readonly glow = LAMP_NAMES.map((name) => ({ name, light: new Afterglow(LEAST[name] ?? 0) }));
  private readonly row: (Lamp | null)[] = LAMP_NAMES.map(() => null);
  private clock = 0;

  update(dt: number, lamps: Record<Lamp, boolean>): void {
    this.clock = (this.clock + dt) % BLINK;
    for (const { name, light } of this.glow) {
      const at = this.row.indexOf(name);
      const lit = light.update(lamps[name], dt);
      if (lit && at < 0) this.row[this.row.indexOf(null)] = name;
      else if (!lit && at >= 0) this.row[at] = null;
    }
  }

  private get dark(): boolean {
    return this.clock > BLINK / 2;
  }

  /** No lamp is lit further right than the first place. */
  get few(): boolean {
    return this.row.every((name, place) => !name || place === 0);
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
