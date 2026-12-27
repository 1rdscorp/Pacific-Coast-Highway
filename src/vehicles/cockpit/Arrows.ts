/** The two green arrows of the turn signals. They have places of their own on both driver's displays, so no other lamp moves when they blink. */
import { ARROWS, LAMPS } from '../../ui/lamps';
import type { Dash } from '../Vehicle';
import { INK, symbol, type Pen } from './pen';

/** The symbols fill a square of so many units, and each arrow is so many millimetres wide. */
const UNITS = 32;
const WIDE = 12;

export class Arrows {
  private lit: readonly boolean[] = [false, false];

  /** Tells whether one of them has come on or gone out. */
  update({ lamps }: Dash): boolean {
    const now = ARROWS.map((name) => lamps[name]);
    const changed = now.some((on, k) => on !== this.lit[k]);
    this.lit = now;
    return changed;
  }

  looks(): string {
    return ARROWS.filter((_, k) => this.lit[k]).join('+');
  }

  /** Their middles are at the height y, and so far from the left and from the right edge of a display that is `width` wide. */
  draw(pen: Pen, width: number, y: number, edge: number): void {
    ARROWS.forEach((name, k) => {
      if (this.lit[k]) symbol(pen, LAMPS[name].symbol, (k ? width - edge : edge) - WIDE / 2, y - WIDE / 2, WIDE / UNITS, INK[LAMPS[name].tone]);
    });
  }
}
