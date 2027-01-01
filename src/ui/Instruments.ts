/**
 * What a driver reads off the dashboard: revs, speed, gear and the arrows of the turn signals on one plate, next to it the warning lamps that are lit, and above
 * it the gauges that only a truck has.
 *
 * It follows the vehicle at every frame. So it touches the page only when something looks different, and what moves all the time,
 * like the rev counter, is only ever stretched: the browser has no layout to work out for that.
 */
import { damp } from '../core/math';
import type { Dash } from '../vehicles/Vehicle';
import { Bar } from './Bar';
import { el, Live } from './dom';
import { ARROWS, COMING_AND_GOING, LAMPS, lampPlate, LEAST_LIT, symbolOf } from './lamps';
import { timeToShift } from './shiftLight';
import { Afterglow, steady } from './steady';
import { OffroadGauges } from './OffroadGauges';
import { TruckGauges } from './TruckGauges';

/** Half-life of the rev counter's movement, seconds. Takes out any trembling and is too short to notice. */
const REV_EASE = 0.03;

export class Instruments {
  readonly plate: HTMLElement;
  readonly lamps: HTMLElement;
  readonly truck = new TruckGauges();
  readonly offroad = new OffroadGauges();
  private readonly speed = new Live(el('b', { class: 'mph' }));
  private readonly selector = new Live(el('span', { class: 'selector' }));
  private readonly gear = new Live(el('span', { class: 'number' }));
  /** The rev counter, below the red line and beyond it. */
  private readonly revs = new Bar();
  private readonly redRevs = new Bar('red');
  private readonly scale = el('span', { class: 'revs', 'aria-hidden': 'true' }, this.revs.node, this.redRevs.node);
  /** One at each end of the rev counter. They have their place while they are dark, too. */
  private readonly arrows = ARROWS.map((name) => ({ name, node: el('span', { class: 'signal', 'aria-hidden': 'true' }, symbolOf(name)) }));
  private readonly lights = COMING_AND_GOING.map((name) => ({
    name, glow: new Afterglow(LEAST_LIT[name] ?? 0),
    node: el('span', { title: LAMPS[name].says }, lampPlate(name), el('span', { class: 'visually-hidden' }, LAMPS[name].says)),
  }));
  /** Where lamps can stand: one place for each that a vehicle can have lit at once. It has low or high beams, and `stabilityOff` is the car's and `antiLockOff` the truck's. */
  private readonly places = COMING_AND_GOING.slice(2).map(() => el('li'));
  private mph = 0;
  private shift = false;
  private rpm = 0;
  private redline = 0;
  private maxRpm = 0;

  constructor() {
    const [left, right] = this.arrows;
    this.plate = el('div', { class: 'dials' }, el('div', { class: 'upper' }, left!.node, this.scale, right!.node),
      this.speed.node, el('span', { class: 'unit' }, 'mph'), el('span', { class: 'gear' }, this.selector.node, this.gear.node));
    this.lamps = el('ul', { class: 'lamps', 'aria-label': 'Lamps' }, ...this.places);
  }

  /** `asks`: see OffroadGauges. */
  update(dt: number, speedMph: number, dash: Dash, asks = false): void {
    this.mph = steady(speedMph, this.mph);
    this.speed.text(String(this.mph));
    this.selector.text(dash.selector);
    this.gear.text(dash.gear ? String(dash.gear) : '');
    this.shift = timeToShift(dash, this.shift);
    const looks = this.plate.classList; // leaves the page alone when a name is already there, or already gone
    looks.toggle('by-hand', dash.selector === 'M');
    looks.toggle('tenth', dash.gear > 9); // two figures need more room
    looks.toggle('shift', this.shift);
    for (const { name, node } of this.arrows) node.classList.toggle('lit', dash.lamps[name]);
    this.showLamps(dt, dash);
    this.showRevs(dt, dash);
    if (dash.truck) this.truck.update(dt, dash.truck);
    if (dash.offroad) this.offroad.update(dash.offroad, asks);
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
