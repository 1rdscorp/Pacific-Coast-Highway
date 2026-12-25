/** A slider with its name, its value, and a word at each end; or a switch. Both take effect at once. */
import { DIALS, type DialName } from '../../config/controls';
import type { Controls } from '../../input/Controls';
import { el, Live } from '../dom';
import { DIAL_TEXTS } from './dialTexts';

export interface SliderText { name: string; ends?: [least: string, most: string]; says?: string; show(value: number): string }
export interface Scale { least: number; most: number; step: number; start: number }
/** What the game really makes of a value, and a sentence about that if it is not what the player has asked for. */
export interface InUse { value: number; note?: string }

let count = 0;

export class Slider {
  readonly node: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly value = new Live(el('b', { 'aria-hidden': 'true' })); // the slider itself says it
  private readonly told: Live | null;
  private start = NaN;

  constructor(private readonly text: SliderText, private readonly scale: Scale, set: (value: number) => void) {
    const id = `dial-${count++}`;
    const { name, ends, says } = text;
    this.told = says ? new Live(el('p', { id: `${id}-says` })) : null;
    const told = this.told?.node ?? null;
    const common = { id, 'aria-describedby': told?.id };
    if (ends) {
      this.input = el('input', { ...common, type: 'range', min: scale.least, max: scale.most, step: scale.step, oninput: () => set(Number(this.input.value)) });
      this.mark(scale.start);
      this.node = el('div', { class: 'dial' }, el('label', { for: id }, name), this.value.node,
        el('div', { class: 'travel' }, el('span', { 'aria-hidden': 'true' }, ends[0]), this.input, el('span', { 'aria-hidden': 'true' }, ends[1])), told);
    } else {
      this.input = el('input', { ...common, type: 'checkbox', role: 'switch', onchange: () => set(Number(this.input.checked)) });
      this.node = el('div', { class: 'dial switch' }, el('label', { for: id }, name), this.value.node, this.input, told);
    }
  }

  /** Marks where the slider stands at first. */
  mark(start: number): void {
    if (start !== this.start) this.input.style.setProperty('--start', String(this.way((this.start = start))));
  }

  show({ value, note }: InUse): void {
    const { input, text } = this;
    const says = text.show(value);
    if (text.ends) {
      if (Number(input.value) !== value) input.value = String(value);
      input.setAttribute('aria-valuetext', says);
      input.style.setProperty('--at', String(this.way(value)));
    } else input.checked = value > 0;
    this.value.text(says);
    this.told?.text([text.says, note].filter(Boolean).join(' '));
  }

  /** From one end to the other, 0 to 1. */
  private way(value: number): number {
    return (value - this.scale.least) / (this.scale.most - this.scale.least);
  }
}

/** One of the DIALS of config/controls.ts. The same one can be on two pages: they follow each other. `inUse` tells what this window makes of it, if that matters. */
export function dialSlider(name: DialName, controls: Controls, inUse?: (asked: number) => InUse): HTMLElement {
  let shown = NaN;
  const show = () => {
    shown = controls.dial(name);
    slider.show(inUse?.(shown) ?? { value: shown });
  };
  const slider = new Slider(DIAL_TEXTS[name], { ...DIALS[name], start: controls.start(name) }, (value) => {
    controls.turn(name, value);
    show(); // also if that has changed nothing: then the slider goes back
  });
  controls.events.on('change', (board) => { if (board === null && controls.dial(name) !== shown) show(); });
  if (inUse) window.addEventListener('resize', show);
  show();
  return slider.node;
}
