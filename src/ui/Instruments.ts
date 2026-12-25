/**
 * What a driver reads off the dashboard: revs, speed and gear on one plate, next to it the warning lamps that are lit, and above it
 * the gauges that only a truck has.
 *
 * It follows the vehicle at every frame. So it touches the page only when something looks different, and what moves all the time,
 * like the rev counter, is only ever stretched: the browser has no layout to work out for that.
 */
import { damp } from '../core/math';
import type { Dash, Lamp } from '../vehicles/Vehicle';
import { Bar } from './Bar';
import { el, Live } from './dom';
import { LAMP_NAMES, LAMPS, lampPlate } from './lamps';
import { Afterglow, latch, steady } from './steady';
import { TruckGauges } from './TruckGauges';

/** The speed turns yellow when this far over the limit, mph. */
const SPEEDING_MARGIN = 3;
/** Shifting by hand, the gear lights up at this share of the red line: time for the next one. */
const SHIFT_LIGHT = { on: 0.9, off: 0.86 };
/** Half-life of the rev counter's movement, seconds. Takes out any trembling and is too short to notice. */
const REV_EASE = 0.03;
/** ABS and stability control often work for an instant only. Their lamps stay on at least this long, seconds: two blinks. */
const LEAST_LIT: Partial<Record<Lamp, number>> = { abs: 0.72, stability: 0.72 };

export class Instruments {
  readonly plate: HTMLElement;
  readonly lamps: HTMLElement;
  readonly truck = new TruckGauges();
  /** The speed limit where the car is. */
  limitMph = Infinity;
  private readonly speed = new Live(el('b', { class: 'mph' }));
  private readonly selector = new Live(el('span', { class: 'selector' }));
  private readonly gear = new Live(el('span', { class: 'number' }));
  /** The rev counter, below the red line and beyond it. */
  private readonly revs = new Bar();
  private readonly redRevs = new Bar('red');
  private readonly scale = el('span', { class: 'revs', 'aria-hidden': 'true' }, this.revs.node, this.redRevs.node);
  private readonly lights = LAMP_NAMES.map((name) => ({
    name, glow: new Afterglow(LEAST_LIT[name] ?? 0),
    node: el('span', { title: LAMPS[name].says }, lampPlate(name), el('span', { class: 'visually-hidden' }, LAMPS[name].says)),
  }));
  /** Where lamps can stand: one place for each that a vehicle can have lit at once. `stabilityOff` is the car's and `antiLockOff` the truck's. */
  private readonly places = LAMP_NAMES.slice(1).map(() => el('li'));
  private mph = 0;
  private shift = false;
  private rpm = 0;
  private redline = 0;
  private maxRpm = 0;

  constructor() {
    this.plate = el('div', { class: 'dials' }, this.scale,
      this.speed.node, el('span', { class: 'unit' }, 'mph'), el('span', { class: 'gear' }, this.selector.node, this.gear.node));
    this.lamps = el('ul', { class: 'lamps', 'aria-label': 'Warning lamps' }, ...this.places);
  }

  update(dt: number, speedMph: number, dash: Dash): void {
    this.mph = steady(speedMph, this.mph);
    this.speed.text(String(this.mph));
    this.selector.text(dash.selector);
    this.gear.text(dash.gear ? String(dash.gear) : '');
    const byHand = dash.selector === 'M';
    this.shift = byHand && latch(dash.rpm / dash.redline, this.shift, SHIFT_LIGHT);
    const looks = this.plate.classList; // leaves the page alone when a name is already there, or already gone
    looks.toggle('by-hand', byHand);
    looks.toggle('tenth', dash.gear > 9); // two figures need more room
    looks.toggle('shift', this.shift);
    looks.toggle('speeding', this.mph > this.limitMph + SPEEDING_MARGIN);
    this.showLamps(dt, dash);
    this.showRevs(dt, dash);
    if (dash.truck) this.truck.update(dt, dash.truck);
  }

  /** A lamp takes the first free place and keeps it until it goes out, so none ever moves while it is lit. */
  private showLamps(dt: number, dash: Dash): void {
    const fresh: HTMLElement[] = [];
    for (const { name, glow, node } of this.lights) {
      const lit = glow.update(dash.lamps[name], dt);
      if (lit && !node.parentNode) fresh.push(node);
      else if (!lit && node.parentNode) node.remove();
    }
    for (const node of fresh) this.places.find((place) => !place.firstChild)?.append(node);
  }

  private showRevs(dt: number, { rpm, redline, maxRpm }: Dash): void {
    if (redline !== this.redline || maxRpm !== this.maxRpm) { // another engine, another scale
      this.redline = redline;
      this.maxRpm = maxRpm;
      this.scale.style.setProperty('--redline', `${(100 * redline) / maxRpm}%`);
      this.scale.style.setProperty('--thousand', `${1e5 / maxRpm}%`);
    }
    this.rpm += (rpm - this.rpm) * damp(REV_EASE, dt);
    this.revs.show(this.rpm / redline);
    this.redRevs.show((this.rpm - redline) / (maxRpm - redline));
  }
}
