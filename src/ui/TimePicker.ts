/**
 * The time of day: a clock, a slider on a band with the colours of the sky at every hour, and a switch for how fast the clock runs while one drives. Over the
 * slider stands what is in the sky then: the sun on its way from the hills to the sea, or the moon.
 */
import { moonAt, sunAt, type Direction, type Spot } from '../conditions/sunPath';
import { DATE, PACES, type PaceName, type WeatherName } from '../config/conditions';
import { drawing, el, Live } from './dom';
import { skyBand } from './skyColours';
import { clockTime, DayParts } from './timeWords';

/** Minutes from one place of the slider to the next, and in a day. */
const STEP = 5;
const DAY = 24 * 60;
/** The band ends at this height above the horizon, radians: a little higher than the sun ever stands, and the whole of it can be seen at noon. */
const TOP = 1.7;
/** The moon comes out in it when the sun is so far below the horizon, as a sine: 4 degrees. */
const DARK = -0.07;

/** The switch for the clock: in words, in short beside the part of the day, and in signs as on a player for films, for a pause, for playing and for running ahead. */
export const PACE_TEXTS: Record<PaceName, { says: string; short: string; sign: string }> = {
  stopped: { says: 'The clock stands still', short: 'clock stopped', sign: '<path d="M7.2 5.5h3.4v13H7.2zM13.4 5.5h3.4v13h-3.4z"/>' },
  real: { says: 'The clock runs in real time while you drive', short: 'real time', sign: '<path d="M8 5l10.6 7L8 19z"/>' },
  fast: { says: 'While you drive, an hour goes by in two minutes', short: 'running fast', sign: '<path d="M3.6 5.6l8.4 6.4-8.4 6.4zM12 5.6l8.4 6.4-8.4 6.4z"/>' },
};
const PACE_NAMES = Object.keys(PACES) as PaceName[];

/** How high something stands in the band, 0 at the horizon and 1 at the upper edge. */
const height = ({ y }: Direction): number => Math.asin(y) / TOP;
/** The way of the sun across the band, for a drawing that is 24 hours wide and 1 high. */
const sunPath = (spot: Spot): string => Array.from({ length: 97 }, (_, k) => `${k ? 'L' : 'M'}${k / 4} ${(1 - height(sunAt(spot, k / 4))).toFixed(3)}`).join('');

/** What it is like outside: the clock, hours, how fast it runs, and the weather that was chosen. While that is `coming` it is not there yet. */
export interface Outside { readonly clock: number; readonly pace: number; readonly weather: WeatherName; readonly coming: boolean }
export interface TimeActions { time(hours: number): void; pace(name: PaceName): void }

export class TimePicker {
  readonly root: HTMLElement;
  private readonly clock = new Live(el('b'));
  private readonly says = new Live(el('span'));
  private readonly slider: HTMLInputElement;
  private readonly day: HTMLElement;
  private readonly paces: Record<PaceName, HTMLInputElement>;
  private readonly parts: DayParts;
  private shown = '';

  /** `spot` is where on earth the clock runs. */
  constructor(private readonly actions: TimeActions, private readonly spot: Spot) {
    this.parts = new DayParts(spot);
    const { rise, set } = this.parts.sun;
    this.slider = el('input', {
      type: 'range', min: 0, max: DAY - STEP, step: STEP, 'aria-label': 'Time of day', oninput: () => actions.time(Number(this.slider.value) / 60),
    });
    const sky = el('div', { class: 'sky', 'aria-hidden': 'true', style: `--low: ${skyBand(spot, 'low')}; --high: ${skyBand(spot, 'high')}` },
      drawing(`<svg viewBox="0 0 24 1" preserveAspectRatio="none"><path d="${sunPath(spot)}"/></svg>`),
      el('i', { class: 'sun' }), el('i', { class: 'moon' }), el('i', { class: 'sea' }));
    this.day = el('div', { class: 'day' }, sky, this.slider,
      el('div', { class: 'marks', 'aria-hidden': 'true' }, this.mark('Sunrise', rise), this.mark('Noon', 12), this.mark('Sunset', set)));
    const pace = (name: PaceName) => el('input', { type: 'radio', name: 'pace', value: name, 'aria-label': PACE_TEXTS[name].says, onchange: () => actions.pace(name) });
    this.paces = { stopped: pace('stopped'), real: pace('real'), fast: pace('fast') };
    this.root = el('div', { class: 'time' },
      el('p', { class: 'now' }, this.clock.node, this.says.node),
      el('fieldset', { class: 'paces' }, el('legend', { class: 'visually-hidden' }, 'Clock'), ...PACE_NAMES.map((name) =>
        el('label', { title: PACE_TEXTS[name].says }, this.paces[name], drawing(`<svg viewBox="0 0 24 24" aria-hidden="true">${PACE_TEXTS[name].sign}</svg>`)))),
      this.day,
    );
  }

  /** A word under the band. A click on it goes there, and the arrow keys go on from it. Whoever has no mouse uses the slider. */
  private mark(name: string, hours: number): HTMLElement {
    const go = () => {
      this.actions.time((Math.round((hours * 60) / STEP) * STEP) / 60);
      this.slider.focus({ preventScroll: true });
    };
    return el('span', { style: `--at: ${hours / 24}`, onclick: go }, name);
  }

  /** What there is right now. Call it as often as you like: the page is only touched when something is different. */
  show({ clock, pace, weather }: Outside): void {
    const now = [clock, pace, weather].join();
    if (now === this.shown) return;
    this.shown = now;
    const { slider, day, paces } = this;
    const name = PACE_NAMES.find((n) => PACES[n] === pace);
    const part = this.parts.at(clock);
    this.clock.text(clockTime(clock));
    this.says.text(name ? `${part}, ${PACE_TEXTS[name].short}` : part);
    for (const n of PACE_NAMES) paces[n].checked = n === name;
    const minutes = String(Math.min(DAY - STEP, Math.round((clock * 60) / STEP) * STEP));
    if (slider.value !== minutes) slider.value = minutes;
    slider.setAttribute('aria-valuetext', `${clockTime(clock)}, ${part.toLowerCase()}`);
    const [sun, moon] = [sunAt(this.spot, clock), moonAt(this.spot, clock, DATE.moon)];
    for (const [what, value] of [['at', clock / 24], ['sun', height(sun)], ['moon', height(moon)]] as const) day.style.setProperty(`--${what}`, value.toFixed(4));
    day.classList.toggle('dark', sun.y < DARK);
    day.dataset.weather = weather;
  }
}
