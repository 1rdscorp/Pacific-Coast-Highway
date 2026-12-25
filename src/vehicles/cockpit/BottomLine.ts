/** The lowest line of both driver's displays: warning lamps, and beside them the miles or a warning in words. */
import type { Dash } from '../Vehicle';
import { block, count, INK, measure, write, type Pen } from './pen';
import { Telltales } from './Telltales';
import { warning, type Warning } from './warnings';

/** Height of the line, how far it stays away from the edges of the display, and the room that a lamp takes, millimetres. */
const HIGH = 15;
const EDGE = 2;
const LAMP = { size: 15, step: 16.4 };
/** The letters of a warning and the room at both ends of them, millimetres. Before they get narrower than this share of their width, it is said in short. */
const WORDS = { high: 8.5, beside: 3, tightest: 0.68 };

export class BottomLine {
  private readonly lamps = new Telltales();
  private tenths = 0;
  private warning: Warning | null = null;

  update(dt: number, speedMph: number, dash: Dash): void {
    this.warning = warning(speedMph, dash);
    this.lamps.update(dt, dash.lamps, this.warning?.lamp);
    this.tenths = Math.floor(dash.odometer * 10); // of a mile
  }

  /** The miles have the line to themselves, but for one lamp. */
  private get milesShow(): boolean {
    return !this.warning && this.lamps.places < 2;
  }

  looks(): string {
    return `${this.warning?.words ?? ''} ${this.milesShow ? this.tenths : ''} ${this.lamps.looks()}`;
  }

  /** On a display that is `width` wide, with its middle at the height y. */
  draw(pen: Pen, width: number, y: number): void {
    this.lamps.draw(pen, EDGE + LAMP.size / 2, y, LAMP.size, LAMP.step);
    if (this.warning) {
      const from = EDGE + this.lamps.places * LAMP.step;
      this.drawWarning(pen, this.warning, from, y, width - EDGE - from);
    }
    if (!this.milesShow) return;
    write(pen, 'mi', width - 3, y, 7.5, { weight: 600, colour: INK.faint, align: 'right' });
    count(pen, (this.tenths / 10).toLocaleString('en-US', { minimumFractionDigits: 1 }), width - 17, y, 7.5);
  }

  /** In a bright field that begins at x. */
  private drawWarning(pen: Pen, { words, short, urgent }: Warning, x: number, y: number, wide: number): void {
    const most = wide - 2 * WORDS.beside;
    const tight = measure(pen, words, WORDS.high) * WORDS.tightest > most;
    block(pen, x, y - HIGH / 2, wide, HIGH, urgent ? INK.red : INK.yellow);
    write(pen, (tight && short) || words, x + wide / 2, y, WORDS.high, { colour: INK.ground, align: 'center', most });
  }
}
