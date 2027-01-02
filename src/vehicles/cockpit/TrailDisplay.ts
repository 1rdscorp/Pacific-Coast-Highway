/**
 * The driver's display of a 4x4, between the dials. From the seat it takes the place of two plates on the screen (ui/Instruments.ts, ui/OffroadGauges.ts): gear and speed; how steeply the vehicle stands and
 * leans, with two small pictures of it that do the same; and what the driver has switched: drive, lockers, tires, hill descent and winch. Below that are warning lamps, miles or a warning, as in every vehicle.
 */
import { timeToShift } from '../../ui/shiftLight';
import { STANDS, wheelsUp } from '../../ui/silhouettes';
import { latch, steady } from '../../ui/steady';
import type { Dash, Drive, OffroadDash } from '../Vehicle';
import { Arrows } from './Arrows';
import { BottomLine } from './BottomLine';
import { block, count, fit, INK, symbol, write, type Pen } from './pen';
import type { Picture } from './Sheet';

/** The size that everything is laid out for, millimetres. On a display of another size it grows or shrinks together. */
const SIZE = { width: 100, height: 66 };
/** Middles of the arrows for the turn signals: from the edge on their side, and from the upper one. The gear stands between two places, and the speed ends at the third. */
const ARROW = { edge: 7.5, y: 9.5 };
const GEAR = [15, 34.5] as const;
const SPEED = 70;
/** The two pictures turn about their middle: where that is on the display, the length of a tenth of a metre, and where it is in the drawing. Then the line of the ground, half its length, and where the degrees stand. */
const PITCH = { x: 11.5, y: 27.4, scale: 0.43, middle: [23.5, 5] } as const;
const ROLL = { x: 32.5, y: 26.8, scale: 0.6, middle: [11, 5.2] } as const;
const TILT = { ground: 31.7, half: 9.5, degrees: 43.5, high: 8.5 };
/** What is switched stands in three rows from here to there, at these heights, each so high. */
const SWITCHES = { from: 45, to: 98, rows: [24, 34, 44], high: 8.8, letters: 6.8, gap: 1.5 } as const;
/** In the last row are two symbols with a number, and a unit in smaller letters: where each begins. Hill descent control keeps 8 mph at most, so its number has one digit. */
const READINGS = { tires: 45, descent: 81, symbol: 7.8, unit: 5 };
const DRIVES: readonly Drive[] = ['2H', '4H', '4L'];
/** Two lockers share their row. The rear one, whose word is shorter, gets so much of it. */
const REAR = 0.43;
/** The angles are read again after so many seconds: on a rough trail they change all the time, and nobody can read faster. */
const AGAIN = 0.2;
/** From its marks on an angle is yellow, and red. It goes back a little later than it came. */
const LEVEL = { on: 1, off: 0.94 };
const DEGREES = 180 / Math.PI;

/** A lock, an arrow down a slope and a tire, for what has no room for its name. In squares of 24. The help explains them. */
export const LOCK = '<path fill-rule="evenodd" d="M4.5 10.5h15A1.5 1.5 0 0 1 21 12v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 21v-9a1.5 1.5 0 0 1 1.5-1.5zM6.2 10.5V8a5.8 5.8 0 0 1 11.6 0v2.5h-2.9V8a2.9 2.9 0 0 0-5.8 0v2.5z"/>';
export const DOWNHILL = '<path d="M1 10v12h22z"/><path d="M8.5 2.5l8.7 4.8 1.4-2.5 3.9 8.9-9.6 1.4 1.4-2.5-8.7-4.8z"/>';
export const TIRE = '<path fill-rule="evenodd" d="M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zm0 5.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/>';
const UNITS = 24;

/** One angle: in whole degrees, and how close it is to the limit. */
class Angle {
  degrees = 0;
  private close = false;
  private tips = false;

  read(radians: number, [close, tips]: readonly [number, number]): void {
    const degrees = steady(radians * DEGREES, this.degrees);
    this.degrees = degrees === -180 ? 180 : degrees; // on its roof that is the same
    this.close = latch(Math.abs(radians) / close, this.close, LEVEL);
    this.tips = latch(Math.abs(radians) / tips, this.tips, LEVEL);
  }

  get colour(): string {
    return this.tips ? INK.red : this.close ? INK.yellow : INK.text;
  }
}

export class TrailDisplay implements Picture {
  /** The speed is over the limit, and is shown in yellow. */
  tooFast = false;
  readonly arrows = new Arrows();
  private readonly bottom = new BottomLine();
  private readonly pitch = new Angle();
  private readonly roll = new Angle();
  /** It has rolled so far that its wheels are up. */
  private over = false;
  /** Seconds until the angles are read again. */
  private rest = 0;
  private selector: Dash['selector'] = 'P';
  private gear = 0;
  private shift = false;
  private mph = 0;
  private offroad: OffroadDash | null = null;
  private figures = { psi: 0, descent: 0, feet: 0 };

  update(dt: number, speedMph: number, dash: Dash): void {
    this.bottom.update(dt, speedMph, dash);
    this.selector = dash.selector;
    this.gear = dash.gear;
    this.shift = timeToShift(dash, this.shift);
    this.mph = steady(speedMph, this.mph);
    const now = (this.offroad = dash.offroad!);
    this.rest -= dt;
    if (this.rest <= 0) {
      this.rest = AGAIN;
      this.pitch.read(now.pitch, now.marks.pitch);
      this.roll.read(now.roll, now.marks.roll);
      this.over = wheelsUp(now.roll, this.over);
    }
    const { figures } = this;
    figures.psi = steady(now.tires.psi, figures.psi);
    figures.descent = Math.round(now.descent.mph);
    figures.feet = steady(now.winch.feet, figures.feet);
  }

  looks(): string {
    const { pitch, roll, figures, offroad: now } = this;
    return [
      this.selector, this.gear, this.shift, this.mph, this.tooFast, pitch.degrees, pitch.colour, roll.degrees, roll.colour, this.over,
      now && [now.shape, now.drive, now.shifting, now.rearLocked, now.frontLocked, now.locking, figures.psi, now.tires.changing],
      now?.descent.on && [figures.descent, now.descent.holds], now?.winch.hooked && [figures.feet, now.winch.turns], this.arrows.looks(), this.bottom.looks(),
    ].join(' ');
  }

  draw(pen: Pen, width: number, height: number): void {
    fit(pen, width, height, SIZE);
    this.arrows.draw(pen, SIZE.width, ARROW.y, ARROW.edge);
    const [from, to] = GEAR;
    block(pen, from, 2, to - from, 15, this.shift ? INK.yellow : INK.text);
    write(pen, this.selector + (this.gear || ''), (from + to) / 2, ARROW.y, 10.5, { colour: INK.ground, align: 'center', most: to - from - 3 });
    count(pen, String(this.mph), SPEED, ARROW.y, 13.5, this.tooFast ? INK.yellow : INK.text);
    write(pen, 'mph', SPEED + 1.5, ARROW.y + 4.2, 5, { weight: 600, colour: INK.faint });
    if (this.offroad) {
      const { beside, behind } = STANDS[this.offroad.shape];
      drawTilt(pen, this.pitch, -1, beside, PITCH, this.over); // its nose points to the right
      drawTilt(pen, this.roll, 1, behind, ROLL);
      this.drawSwitches(pen, this.offroad);
    }
    this.bottom.draw(pen, SIZE.width, 57.5);
  }

  private drawSwitches(pen: Pen, now: OffroadDash): void {
    const { from, to, rows: [first, second, third], high, letters, gap } = SWITCHES;
    const each = (to - from + gap) / DRIVES.length;
    DRIVES.forEach((name, k) => field(pen, name, from + k * each, first, each - gap, name === now.drive, now.shifting));

    symbol(pen, LOCK, from, second - high / 2, high / UNITS, now.rearLocked || now.frontLocked ? INK.text : INK.faint);
    const begins = from + high + gap;
    const ends = now.frontLocked === null ? to : begins + REAR * (to - begins);
    field(pen, 'REAR', begins, second, ends - begins, now.rearLocked, now.locking);
    if (now.frontLocked !== null) field(pen, 'FRONT', ends + gap, second, to - ends - gap, now.frontLocked, now.locking);

    const { psi, descent, feet } = this.figures;
    if (now.winch.hooked) {
      const colour = now.winch.turns ? INK.yellow : INK.text;
      write(pen, 'WINCH', from, third, letters, { colour, weight: 600, most: 26 });
      write(pen, `${feet} ft`, to, third, letters, { colour, align: 'right', most: 24 });
      return;
    }
    drawReading(pen, TIRE, READINGS.tires, psi, 'psi', now.tires.changing ? INK.yellow : INK.text);
    if (now.descent.on) drawReading(pen, DOWNHILL, READINGS.descent, descent, '', now.descent.holds ? INK.green : INK.text);
  }
}

/** A symbol and a number in the last row. */
function drawReading(pen: Pen, picture: string, x: number, number: number, unit: string, colour: string): void {
  const { rows: [, , y], letters, gap } = SWITCHES;
  const at = x + READINGS.symbol + gap;
  symbol(pen, picture, x, y - READINGS.symbol / 2, READINGS.symbol / UNITS, colour === INK.text ? INK.faint : colour);
  const wide = write(pen, String(number), at, y, letters, { colour });
  write(pen, unit, at + wide + 1, y + (letters - READINGS.unit) / 2, READINGS.unit, { colour: INK.faint, weight: 600 });
}

/** A word that is switched on or off: on in a bright field, in yellow while the gears are still on their way. */
function field(pen: Pen, word: string, x: number, y: number, wide: number, on: boolean, moves: boolean): void {
  const { high, letters } = SWITCHES;
  block(pen, x, y - high / 2, wide, high, on ? (moves ? INK.yellow : INK.text) : INK.block);
  write(pen, word, x + wide / 2, y, letters, { colour: on ? INK.ground : INK.faint, align: 'center', most: wide - 2 });
}

/** The vehicle as it stands, over level ground, and below it the angle. `way` is 1 if it turns clockwise for an angle above 0. `over`: with the wheels up. */
function drawTilt(pen: Pen, angle: Angle, way: 1 | -1, picture: string, { x, y, scale, middle: [a, b] }: typeof PITCH | typeof ROLL, over = false): void {
  const { ground, half, degrees, high } = TILT;
  pen.fillStyle = INK.block;
  pen.fillRect(x - half, ground, 2 * half, 0.9);
  pen.save();
  pen.translate(x, y);
  pen.rotate((way * angle.degrees) / DEGREES);
  if (over) pen.scale(1, -1);
  symbol(pen, picture, -a * scale, -b * scale, scale, angle.colour);
  pen.restore();
  write(pen, `${Math.abs(angle.degrees)}°`, x + 1, degrees, high, { colour: angle.colour, align: 'center', most: 2 * half + 1 });
}
