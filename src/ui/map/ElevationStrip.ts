/** The road's ups and downs from north to south. Point at it, or use the arrow keys, to pick a spot. */
import { clamp, M_TO_FT } from '../../core/math';
import type { Landmark } from '../../map/types';
import { el } from '../dom';
import { GREEN, INK } from './colours';
import { prepare } from './picture';
import type { RouteOutline } from './RouteOutline';

/** One press of an arrow key moves a tenth of a mile. */
const KEY_STEP = 160.9344;
const GRID_FEET = 200;

export interface StripActions {
  /** A spot to mark, or null for none, and what the player can do there. */
  preview(s: number | null, title?: string): void;
  go(s: number): void;
}

export class ElevationStrip {
  readonly root: HTMLElement;
  /** Reads the chosen spot aloud and gives the strip its keyboard control. */
  readonly slider: HTMLInputElement;
  private readonly canvas = el('canvas', { 'aria-hidden': 'true' });
  private readonly car = el('i', { class: 'strip-car' });
  private readonly pin = el('i', { class: 'strip-pin', hidden: true });
  // where the plot lies inside the strip, pixels: `bottom` is sea level, `top` the highest point of the road
  private width = 0;
  private left = 0;
  private bottom = 0;
  private top = 0;

  constructor(private readonly route: RouteOutline, private readonly landmarks: Landmark[], actions: StripActions) {
    this.slider = el('input', {
      type: 'range', min: 0, max: Math.floor(route.length / KEY_STEP) * KEY_STEP, step: KEY_STEP, class: 'strip-slider',
      'aria-label': 'Place on the road, north to south. Press Enter to drive from there.',
      oninput: () => actions.preview(Number(this.slider.value), 'Press {enter} to drive from here'),
      onblur: () => actions.preview(null),
      onkeydown: (e) => {
        if ((e as KeyboardEvent).key === 'Enter') actions.go(Number(this.slider.value));
      },
    });
    const at = (e: Event) => this.toRoute((e as PointerEvent).offsetX);
    const plot = el('div', {
      class: 'strip-plot',
      onpointermove: (e) => actions.preview(at(e)),
      onpointerleave: () => actions.preview(null),
      onclick: (e) => actions.go(at(e)),
    });
    this.root = el('div', { class: 'strip' }, this.canvas, this.car, this.pin, this.slider, plot);
  }

  private toRoute(px: number): number {
    return clamp((px - this.left) / (this.width - this.left), 0, 1) * this.route.length;
  }

  private xAt(s: number): number {
    return this.left + (s / this.route.length) * (this.width - this.left);
  }

  private yAt(metres: number): number {
    return this.bottom - (metres / this.route.highest) * (this.bottom - this.top);
  }

  private place(marker: HTMLElement, s: number): void {
    marker.style.translate = `${this.xAt(s)}px ${this.yAt(this.route.road.at(s).y)}px`;
  }

  showCar(s: number): void {
    this.place(this.car, s);
  }

  showPin(s: number | null): void {
    this.pin.hidden = s === null;
    if (s !== null) this.place(this.pin, s);
  }

  /** `unit` is the size of 1rem in pixels. */
  draw(unit: number): void {
    const { clientWidth: width, clientHeight: height } = this.root;
    this.width = width;
    this.left = unit * 3;
    this.top = unit * 1.7;
    this.bottom = height - unit * 1.5;
    const g = prepare(this.canvas, width, height);

    g.font = `400 ${unit * 0.82}px Overpass, sans-serif`;
    g.textBaseline = 'middle';
    g.fillStyle = INK;
    g.strokeStyle = 'rgb(20 25 27 / 0.16)';
    g.lineWidth = 1;
    for (let feet = 0; feet < this.route.highest * M_TO_FT; feet += GRID_FEET) {
      const y = Math.round(this.yAt(feet / M_TO_FT)) + 0.5;
      g.beginPath();
      g.moveTo(this.left, y);
      g.lineTo(width, y);
      g.stroke();
      g.textAlign = 'right';
      g.fillText(feet ? String(feet) : '0 ft', this.left - unit * 0.5, y);
    }
    this.drawPostmiles(g, unit);

    const line = new Path2D();
    const { route } = this;
    for (let k = 0; k < route.count; k++) line.lineTo(this.xAt(route.s[k]!), this.yAt(route.y[k]!));
    const area = new Path2D(line);
    area.lineTo(width, this.bottom);
    area.lineTo(this.left, this.bottom);
    g.globalAlpha = 0.13;
    g.fillStyle = GREEN;
    g.fill(area);
    g.globalAlpha = 1;
    g.strokeStyle = GREEN;
    g.lineWidth = 2;
    g.stroke(line);
    this.drawNames(g, unit);
  }

  /** The numbers on the little white paddles beside the road, which fall from north to south. */
  private drawPostmiles(g: CanvasRenderingContext2D, unit: number): void {
    const { road } = this.route;
    const every = this.width > unit * 45 ? 1 : 2;
    g.textAlign = 'center';
    for (let s = 0; s < road.length - 20; s += 20) {
      const mark = Math.floor(road.value('postmile', s));
      if (Math.floor(road.value('postmile', s + 20)) === mark || mark % every) continue;
      const x = this.xAt(s + 10);
      if (x < this.width - unit * 1.5) g.fillText(String(mark), x, this.bottom + unit * 0.95);
      g.fillRect(x, this.bottom, 1, unit * 0.3);
    }
    g.textAlign = 'right';
    g.fillText('PM', this.left - unit * 0.5, this.bottom + unit * 0.95);
  }

  /** Names the landmarks that fit, the highest first. */
  private drawNames(g: CanvasRenderingContext2D, unit: number): void {
    const { road } = this.route;
    const taken: [number, number][] = [];
    g.font = `600 ${unit * 0.85}px Overpass, sans-serif`;
    g.textAlign = 'left';
    g.fillStyle = INK;
    for (const l of [...this.landmarks].sort((a, b) => road.at(b.s).y - road.at(a.s).y)) {
      const width = g.measureText(l.name).width;
      const x = Math.min(Math.max(this.xAt(l.s) - width / 2, this.left), this.width - width - unit * 0.4);
      if (taken.some(([a, b]) => x < b + unit && x + width > a - unit)) continue;
      taken.push([x, x + width]);
      let highest = 0; // clear the hills under the whole word, not just at its middle
      for (let px = x; px <= x + width; px += 4) highest = Math.max(highest, road.at(this.toRoute(px)).y);
      g.fillText(l.name, x, this.yAt(highest) - unit * 0.95);
    }
  }
}
