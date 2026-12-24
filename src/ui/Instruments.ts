/**
 * What a driver reads off the dashboard: revs, speed and gear on one plate, and next to it the warning lamps that are lit.
 *
 * It follows the car at every frame. So it touches the page only when something looks different, and the rev counter,
 * which moves all the time, is only ever stretched: the browser has no layout to work out for that.
 */
import { clamp, damp } from '../core/math';
import type { Dash, Lamp } from '../vehicles/Vehicle';
import { el, Live } from './dom';
import { LAMP_NAMES, LAMPS, lampPlate } from './lamps';
import { Afterglow, latch, steady } from './steady';

/** The speed turns yellow when this far over the limit, mph. */
const SPEEDING_MARGIN = 3;
/** Shifting by hand, the gear lights up at this share of the red line: time for the next one. */
const SHIFT_LIGHT = { on: 0.9, off: 0.86 };
/** Half-life of the rev counter's movement, seconds. Takes out any trembling and is too short to notice. */
const REV_EASE = 0.03;
/** Movements smaller than this share of the rev counter's length are not drawn: about a fifth of a pixel. */
const REV_STEP = 0.001;
/** ABS and stability control often work for an instant only. Their lamps stay on at least this long, seconds: two blinks. */
const LEAST_LIT: Partial<Record<Lamp, number>> = { abs: 0.72, stability: 0.72 };

export class Instruments {
  readonly plate: HTMLElement;
  readonly lamps: HTMLElement;
  /** The speed limit where the car is. */
  limitMph = Infinity;
  private readonly speed = new Live(el('b', { class: 'mph' }));
  private readonly selector = new Live(el('span', { class: 'selector' }));
  private readonly gear = new Live(el('span', { class: 'number' }));
  /** The lit parts of the rev counter, below the red line and beyond it. */
  private readonly revs = el('i');
  private readonly redRevs = el('i');
  private readonly scale = el('span', { class: 'revs', 'aria-hidden': 'true' },
    el('span', {}, this.revs), el('span', { class: 'red' }, this.redRevs));
  private readonly lights = LAMP_NAMES.map((name) => ({
    name, glow: new Afterglow(LEAST_LIT[name] ?? 0), place: 0,
    node: el('li', { title: LAMPS[name].says, hidden: true },
      lampPlate(name), el('span', { class: 'visually-hidden' }, LAMPS[name].says)),
  }));
  private mph = 0;
  private shift = false;
  private rpm = 0;
  private drawnRpm = -Infinity;
  private redline = 0;
  private maxRpm = 0;

  constructor() {
    this.plate = el('div', { class: 'dials' }, this.scale,
      this.speed.node, el('span', { class: 'unit' }, 'mph'), el('span', { class: 'gear' }, this.selector.node, this.gear.node));
    this.lamps = el('ul', { class: 'lamps', 'aria-label': 'Warning lamps' }, ...this.lights.map((l) => l.node));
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
    looks.toggle('shift', this.shift);
    looks.toggle('speeding', this.mph > this.limitMph + SPEEDING_MARGIN);
    this.showLamps(dt, dash);
    this.showRevs(dt, dash);
  }

  /** A lamp takes the first free place and keeps it until it goes out, so none ever moves while it is lit. */
  private showLamps(dt: number, dash: Dash): void {
    for (const light of this.lights) {
      const lit = light.glow.update(dash.lamps[light.name], dt);
      if (lit === (light.place > 0)) continue;
      light.place = lit ? [1, 2, 3, 4].find((place) => this.lights.every((l) => l.place !== place))! : 0;
      light.node.dataset.place = String(light.place);
      light.node.hidden = !lit;
    }
  }

  private showRevs(dt: number, { rpm, redline, maxRpm }: Dash): void {
    if (redline !== this.redline || maxRpm !== this.maxRpm) { // another engine, another scale
      this.redline = redline;
      this.maxRpm = maxRpm;
      this.scale.style.setProperty('--redline', `${(100 * redline) / maxRpm}%`);
      this.scale.style.setProperty('--thousand', `${1e5 / maxRpm}%`);
      this.drawnRpm = -Infinity;
    }
    this.rpm += (rpm - this.rpm) * damp(REV_EASE, dt);
    if (Math.abs(this.rpm - this.drawnRpm) < REV_STEP * maxRpm) return;
    this.drawnRpm = this.rpm;
    this.revs.style.transform = `scaleX(${clamp(this.rpm / redline, 0, 1)})`;
    this.redRevs.style.transform = `scaleX(${clamp((this.rpm - redline) / (maxRpm - redline), 0, 1)})`;
  }
}
