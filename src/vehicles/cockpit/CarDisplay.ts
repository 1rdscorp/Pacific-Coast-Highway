/** The driver's display of the car, between the dials: selector and gear, speed, and below them warning lamps, miles or a warning. */
import { timeToShift } from '../../ui/shiftLight';
import { steady } from '../../ui/steady';
import type { Dash } from '../Vehicle';
import { Arrows } from './Arrows';
import { BottomLine } from './BottomLine';
import { block, count, fit, INK, write, type Pen } from './pen';
import type { Picture } from './Sheet';

/** The size that everything is laid out for, millimetres. On a display of another size it grows or shrinks together. */
const SIZE = { width: 98, height: 66 };
/** Middles of the arrows for the turn signals: from the edge on their side, and from the upper one. */
const ARROW = { edge: 8, y: 29 };

export class CarDisplay implements Picture {
  /** The speed is over the limit, and is shown in yellow. */
  tooFast = false;
  readonly arrows = new Arrows();
  private readonly bottom = new BottomLine();
  private selector: Dash['selector'] = 'P';
  private gear = 0;
  private shift = false;
  private mph = 0;

  update(dt: number, speedMph: number, dash: Dash): void {
    this.bottom.update(dt, speedMph, dash);
    this.selector = dash.selector;
    this.gear = dash.gear;
    this.shift = timeToShift(dash, this.shift);
    this.mph = steady(speedMph, this.mph);
  }

  looks(): string {
    return `${this.selector} ${this.gear} ${this.shift} ${this.mph} ${this.tooFast} ${this.arrows.looks()} ${this.bottom.looks()}`;
  }

  draw(pen: Pen, width: number, height: number): void {
    fit(pen, width, height, SIZE);
    this.drawSelector(pen);
    count(pen, String(this.mph), 72, 33, 22, this.tooFast ? INK.yellow : INK.text);
    this.arrows.draw(pen, SIZE.width, ARROW.y, ARROW.edge);
    write(pen, 'mph', 74.5, 41, 6, { weight: 600, colour: INK.faint });
    this.bottom.draw(pen, SIZE.width, 56.5);
  }

  /** P R N D in a row. The one that is chosen stands in a bright field, with the gear beside it: small in D, large when it is shifted by hand. */
  private drawSelector(pen: Pen): void {
    const byHand = this.selector === 'M';
    ['P', 'R', 'N', byHand ? 'M' : 'D'].forEach((letter, i) => {
      const chosen = letter === this.selector;
      const gear = chosen && this.gear > 0;
      const middle = 17 + i * 17;
      if (chosen) block(pen, middle - 8, 2, gear ? 29 : 16, 15, this.shift ? INK.yellow : INK.text);
      const colour = chosen ? INK.ground : INK.faint;
      write(pen, letter, middle, 9.5, byHand && chosen ? 7 : 10, { colour, align: 'center' });
      if (gear) write(pen, String(this.gear), middle + 12.5, 9.5, byHand ? 11.5 : 7.5, { colour, align: 'center' });
    });
  }
}
