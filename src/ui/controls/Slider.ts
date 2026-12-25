/** A slider with its name, its value, and a word at each end; or a switch. Both take effect at once. */
import { DIALS, type DialName } from '../../config/controls';
import type { Controls } from '../../input/Controls';
import { el } from '../dom';
import { DIAL_TEXTS } from './dialTexts';

export interface SliderText { name: string; ends?: [least: string, most: string]; says?: string; show(value: number): string }
export interface Scale { least: number; most: number; step: number; start: number }

let count = 0;

export class Slider {
  readonly node: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly value = el('b', { 'aria-hidden': 'true' }); // the slider itself says it

  constructor(private readonly text: SliderText, scale: Scale, set: (value: number) => void) {
    const id = `dial-${count++}`;
    const { name, ends, says } = text;
    const told = says ? el('p', { id: `${id}-says` }, says) : null;
    const common = { id, 'aria-describedby': told ? `${id}-says` : null };
    if (ends) {
      this.input = el('input', { ...common, type: 'range', min: scale.least, max: scale.most, step: scale.step, oninput: () => set(Number(this.input.value)) });
      // marks where it stands at first
      this.input.style.setProperty('--start', String((scale.start - scale.least) / (scale.most - scale.least)));
      this.node = el('div', { class: 'dial' }, el('label', { for: id }, name), this.value,
        el('div', { class: 'travel' }, el('span', { 'aria-hidden': 'true' }, ends[0]), this.input, el('span', { 'aria-hidden': 'true' }, ends[1])), told);
    } else {
      this.input = el('input', { ...common, type: 'checkbox', role: 'switch', onchange: () => set(Number(this.input.checked)) });
      this.node = el('div', { class: 'dial switch' }, el('label', { for: id }, name), this.value, this.input, told);
    }
  }

  show(value: number): void {
    const { input, text } = this;
    const says = text.show(value);
    if (text.ends) {
      if (Number(input.value) !== value) input.value = String(value);
      input.setAttribute('aria-valuetext', says);
      input.style.setProperty('--at', String((value - Number(input.min)) / (Number(input.max) - Number(input.min))));
    } else input.checked = value > 0;
    this.value.textContent = says;
  }
}

/** One of the DIALS of config/controls.ts. The same one can be on two pages: they follow each other. */
export function dialSlider(name: DialName, controls: Controls): HTMLElement {
  const slider = new Slider(DIAL_TEXTS[name], { ...DIALS[name], start: controls.start(name) }, (value) => controls.turn(name, value));
  const show = () => slider.show(controls.dial(name));
  controls.events.on('change', (board) => { if (board === null) show(); });
  show();
  return slider.node;
}
