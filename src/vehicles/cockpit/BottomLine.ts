/** The lowest line of both driver's displays: warning lamps and the miles, or a warning in words. */
import type { Dash } from '../Vehicle';
import { block, count, INK, write, type Pen } from './pen';
import { Telltales } from './Telltales';
import { warning, type Warning } from './warnings';

/** Height of the line, and the room that a lamp takes, millimetres. */
const HIGH = 15;
const LAMP = { size: 15, step: 16.4 };

export class BottomLine {
  private readonly lamps = new Telltales();
  private tenths = 0;
  private warning: Warning | null = null;

  update(dt: number, speedMph: number, dash: Dash): void {
    this.lamps.update(dt, dash.lamps);
    this.tenths = Math.floor(dash.odometer * 10); // of a mile
    this.warning = warning(speedMph, dash);
  }

  looks(): string {
    return this.warning?.words ?? `${this.lamps.few ? this.tenths : ''} ${this.lamps.looks()}`;
  }

  /** On a display that is `width` wide, with its middle at the height y. */
  draw(pen: Pen, width: number, y: number): void {
    if (this.warning) {
      const { words, urgent } = this.warning;
      block(pen, 2, y - HIGH / 2, width - 4, HIGH, urgent ? INK.red : INK.yellow);
      write(pen, words, width / 2, y, 8.5, { colour: INK.ground, align: 'center', most: width - 10 });
      return;
    }
    this.lamps.draw(pen, 2 + LAMP.size / 2, y, LAMP.size, LAMP.step);
    if (!this.lamps.few) return; // no room for both
    write(pen, 'mi', width - 3, y, 7.5, { weight: 600, colour: INK.faint, align: 'right' });
    count(pen, (this.tenths / 10).toLocaleString('en-US', { minimumFractionDigits: 1 }), width - 17, y, 7.5);
  }
}
