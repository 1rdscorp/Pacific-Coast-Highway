/**
 * A bar that fills up from the left. It follows a reading at every frame. So it is only ever stretched, which gives the browser no
 * layout to work out, and it leaves the page alone while nobody could see the difference.
 */
import { clamp } from '../core/math';
import { el } from './dom';

/** Movements smaller than this share of its length are not drawn: about a fifth of a pixel. */
const STEP = 0.001;

export class Bar {
  readonly node: HTMLElement;
  private readonly fill = el('i');
  private drawn = -1;

  constructor(name = '') {
    this.node = el('span', { class: `bar ${name}`.trim() }, this.fill);
  }

  /** How full it is, 0 to 1. Both ends are reached exactly. */
  show(share: number): void {
    const full = clamp(share, 0, 1);
    if (full === this.drawn || (Math.abs(full - this.drawn) < STEP && full > 0 && full < 1)) return;
    this.drawn = full;
    this.fill.style.transform = `scaleX(${full})`;
  }
}
