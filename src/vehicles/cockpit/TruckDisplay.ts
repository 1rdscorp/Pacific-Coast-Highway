/**
 * The driver's display of the truck, between the dials. From the seat it takes the place of the plate on the screen (ui/TruckGauges.ts), so
 * it has what the needles do not show: gear, trailer, engine brake, heat of the brakes, and below them warning lamps, miles or a warning.
 * A dashboard without needles for the air gets more rows for that.
 */
import { LEGS, TRACTOR, van } from '../../ui/silhouettes';
import { timeToShift } from '../../ui/shiftLight';
import { Afterglow, steady } from '../../ui/steady';
import { clamp } from '../../core/math';
import type { Dash, TruckDash } from '../Vehicle';
import { Arrows } from './Arrows';
import { BottomLine } from './BottomLine';
import { block, fit, INK, symbol, write, type Pen } from './pen';
import type { Picture } from './Sheet';

/** The size that everything is laid out for, millimetres. On a display of another size it grows or shrinks together. */
const SIZE = { width: 100, height: 66 };
/**
 * The rows are between these heights, and each needs so much of that; more than two of them get smaller. A row has a name, a picture from one of
 * these places to the other, and a word or a number at the end.
 */
const ROWS = { from: 22.5, to: 48.5, each: 11 };
const PICTURE = [47, 76] as const;
const END = 98;
/** The steps of the engine brake are smaller, because its word is long. */
const STEPS = { wide: 5.6, gap: 1.4 };
/** As on the screen: the scale of the heat goes on beyond the point where the brakes have lost half, by this factor; and it is read in steps. */
const HEAT_SCALE = 1.22;
const DEGREES = 10;
/** The engine brake lets go for a moment at every change of gear. That is not worth telling, seconds. */
const GEAR_CHANGE = 0.9;
/** The rig from the side is so many units long. */
const RIG_UNITS = 222;
/** Middles of the arrows for the turn signals: from the edge on their side, and from the upper one. The gear stands between two places, x. */
const ARROW = { edge: 7.5, y: 10.8 };
const GEAR = [16, 46] as const;
/** Beside the gear stand words, and below them the rig: where both begin and end, the height of the letters, and the upper edge of either, millimetres. */
const BESIDE = { x: 50, to: 84, letters: 7.5, words: 2, rig: 12 };

/** On the scale of a bar: where it begins, and its colour. */
type Zone = [begins: number, colour: string];

/** Which needles the dashboard has. */
export interface Has { air: boolean; braking: boolean }

export class TruckDisplay implements Picture {
  readonly arrows = new Arrows();
  private readonly bottom = new BottomLine();
  private readonly holding = new Afterglow(GEAR_CHANGE);
  private selector: Dash['selector'] = 'P';
  private gear = 0;
  private shift = false;
  private truck: TruckDash | null = null;
  private holds = false;
  /** Lit steps of the engine brake. */
  private steps = 0;
  private figures = { heat: 0, air: 0, braking: 0 };

  constructor(private readonly has: Has) {}

  update(dt: number, speedMph: number, dash: Dash): void {
    this.bottom.update(dt, speedMph, dash);
    this.selector = dash.selector;
    this.gear = dash.gear;
    this.shift = timeToShift(dash, this.shift);
    const truck = (this.truck = dash.truck!);
    this.holds = this.holding.update(truck.retarding, dt);
    this.steps = truck.engineBrake || (this.holds ? 1 : 0); // auto-drive works it without the switch
    const { figures } = this;
    figures.heat = steady(truck.drum / DEGREES, figures.heat);
    figures.air = steady(Math.min(truck.air.front, truck.air.rear), figures.air);
    figures.braking = steady(truck.air.applied, figures.braking);
  }

  looks(): string {
    const { figures, has, truck } = this;
    const air = [has.air || figures.air, has.braking || figures.braking]; // what a needle shows is not on it
    return [this.selector, this.gear, this.shift, truck?.trailer, this.steps, this.holds, figures.heat, ...air, this.arrows.looks(), this.bottom.looks()].join(' ');
  }

  draw(pen: Pen, width: number, height: number): void {
    fit(pen, width, height, SIZE);
    this.arrows.draw(pen, SIZE.width, ARROW.y, ARROW.edge);
    const [from, to] = GEAR;
    block(pen, from, 2, to - from, 17.5, this.shift ? INK.yellow : INK.text);
    write(pen, this.selector + (this.gear || ''), (from + to) / 2, 10.8, 12.5, { colour: INK.ground, align: 'center', most: to - from - 4 });
    if (this.truck) {
      this.drawTrailer(pen, this.truck.trailer);
      this.drawRows(pen, this.truck);
    }
    this.bottom.draw(pen, SIZE.width, 57);
  }

  private drawRows(pen: Pen, truck: TruckDash): void {
    const { figures, has, holds, steps } = this;
    const heat = figures.heat * DEGREES;
    const hot: Zone[] = [[truck.fades, INK.yellow], [truck.half, INK.red]];
    const low: Zone[] = [[0, INK.red], [truck.lowAir, INK.text]];
    const rows = [
      (y: number, size: number) => this.drawEngineBrake(pen, y, size, steps, truck.engineBrakeSteps, holds),
      (y: number, size: number) => this.drawBar(pen, y, size, 'BRAKES', `${heat}°`, heat, truck.half * HEAT_SCALE, hot),
    ];
    if (!has.braking) rows.unshift((y, size) => this.drawBar(pen, y, size, 'PEDAL', String(figures.braking), figures.braking, truck.mostAir, []));
    if (!has.air) rows.unshift((y, size) => this.drawBar(pen, y, size, 'AIR', String(figures.air), figures.air, truck.mostAir, low));
    const high = (ROWS.to - ROWS.from) / rows.length;
    rows.forEach((row, i) => row(ROWS.from + (i + 0.5) * high, Math.min(1, high / ROWS.each)));
  }

  private drawEngineBrake(pen: Pen, y: number, size: number, steps: number, of: number, holds: boolean): void {
    const colour = holds ? INK.green : INK.text;
    const [from] = PICTURE;
    const each = STEPS.wide + STEPS.gap;
    write(pen, 'ENG BRAKE', 2, y, 8 * size, { weight: 600, most: from - 5 });
    for (let k = 0; k < of; k++) block(pen, from + k * each, y - 4.2 * size, STEPS.wide, 8.4 * size, k < steps ? colour : INK.block);
    write(pen, holds ? 'HOLDING' : steps ? 'ON' : 'OFF', END, y, 8 * size, { colour, align: 'right', most: END - from - of * each - 1 });
  }

  /** A bar, and under it the zones to stay out of. Bar and number take the colour of the zone they are in. */
  private drawBar(pen: Pen, y: number, size: number, name: string, number: string, value: number, scale: number, zones: Zone[]): void {
    const [from, to] = PICTURE;
    const reach = (reading: number) => (to - from) * clamp(reading / scale, 0, 1);
    const colour = zones.findLast(([begins]) => value >= begins)?.[1] ?? INK.text;
    write(pen, name, 2, y, 8 * size, { weight: 600, most: from - 5 });
    pen.fillStyle = INK.block;
    pen.fillRect(from, y - 4.2 * size, to - from, 5.8 * size);
    pen.fillStyle = colour;
    pen.fillRect(from, y - 4.2 * size, reach(value), 5.8 * size);
    zones.forEach(([begins, tint], i) => {
      if (tint === INK.text) return;
      pen.fillStyle = tint;
      pen.fillRect(from + reach(begins), y + 2.2 * size, reach(zones[i + 1]?.[0] ?? scale) - reach(begins), 2 * size);
    });
    write(pen, number, END, y, 8.5 * size, { colour, align: 'right', most: END - to - 2 });
  }

  /** The rig from the side, and over it how the gears are chosen. While there is no trailer, or its legs move, words say so instead. */
  private drawTrailer(pen: Pen, trailer: TruckDash['trailer']): void {
    const { x, to, letters, words, rig } = BESIDE;
    const most = to - x;
    if (trailer !== 'on') {
      write(pen, 'TRAILER', x, words + letters / 2, letters, { most });
      write(pen, trailer === 'busy' ? 'WAIT' : 'OFF', x, rig + letters / 2, letters, { colour: trailer === 'busy' ? INK.yellow : INK.text });
      return;
    }
    if (this.gear) write(pen, this.selector === 'M' ? 'MANUAL' : 'AUTO', x, words + letters / 2, letters, { weight: 600, most });
    symbol(pen, van(true) + LEGS.up + TRACTOR, x, rig, most / RIG_UNITS, INK.text);
  }
}
