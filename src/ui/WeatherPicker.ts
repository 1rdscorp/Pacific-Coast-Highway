/**
 * The weather: one card for each kind, with a sign as weather forecasts have them. The signs were drawn for this game. In the middle of a drive the weather
 * that is chosen comes only when that goes on, and a line under the cards says so.
 */
import type { WeatherName } from '../config/conditions';
import { drawing, el, Live } from './dom';

/** `soon` is what the menu says until the weather is there, and `comes` the message when it sets out. In the signs `line` marks what is not filled in. */
export const WEATHER_TEXTS: Record<WeatherName, { name: string; soon: string; comes: string; sign: string }> = {
  clear: {
    name: 'Clear', soon: 'Clears up as you drive on', comes: 'Clearing up',
    sign: '<circle cx="12" cy="12" r="4.6"/>'
      + '<path class="line" d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"/>',
  },
  fog: {
    name: 'Fog', soon: 'Rolls in as you drive on', comes: 'Fog is rolling in',
    sign: '<path class="line" d="M5.4 5.4h9.2M18.2 5.4h1.6M2.6 9.8h12M18.2 9.8h3.2M4.2 14.2h2.4M10.2 14.2h11.2M2.6 18.6h9.4M15.6 18.6h3.4"/>',
  },
  rain: {
    name: 'Rain', soon: 'Moves in as you drive on', comes: 'Rain is moving in',
    sign: '<path d="M7.4 14.6a4 4 0 0 1-.3-8 5.4 5.4 0 0 1 10.3 1.2 3.4 3.4 0 0 1-.5 6.8z"/><path class="line" d="M8.2 17.6l-1.4 4M12.6 17.6l-1.4 4M17 17.6l-1.4 4"/>',
  },
};

export class WeatherPicker {
  readonly root: HTMLElement;
  private readonly inputs: Record<WeatherName, HTMLInputElement>;
  private readonly note = new Live(el('p', { class: 'soon', role: 'status' }));

  constructor(pick: (weather: WeatherName) => void) {
    const input = (name: WeatherName) => el('input', { type: 'radio', name: 'weather', value: name, onchange: () => pick(name) });
    this.inputs = { clear: input('clear'), fog: input('fog'), rain: input('rain') };
    this.root = el('fieldset', { class: 'weathers' }, el('legend', { class: 'visually-hidden' }, 'Weather'),
      ...(Object.entries(WEATHER_TEXTS) as [WeatherName, { name: string; sign: string }][]).map(([id, { name, sign }]) =>
        el('label', {}, this.inputs[id], drawing(`<svg viewBox="0 0 24 24" aria-hidden="true">${sign}</svg>`), el('b', {}, name))),
      this.note.node);
  }

  /** `coming`: it has been chosen, but it is not there yet. */
  show(weather: WeatherName, coming: boolean): void {
    this.inputs[weather].checked = true;
    this.note.text(coming ? WEATHER_TEXTS[weather].soon : '');
  }
}
