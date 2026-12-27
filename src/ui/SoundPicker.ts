/** The sound, on one line: a slider for the volume and a switch. Whoever moves the slider wants to hear something, so that switches the sound on. */
import { VOLUME } from '../config/sound';
import { el } from './dom';

/** What there is at the moment. `silent`: nothing can be heard, because the sound is off or the slider at its lower end. */
export interface Loudness { readonly volume: number; readonly silent: boolean }
export interface SoundActions { volume(slider: number): void; sound(on: boolean): void }

/** From one place of the slider to the next, percent. */
const STEP = 5;

export class SoundPicker {
  readonly root: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly on: HTMLInputElement;
  private shown = '';

  constructor(actions: SoundActions, private readonly now: Loudness) {
    this.slider = el('input', {
      type: 'range', min: 0, max: 100, step: STEP, 'aria-label': 'Volume',
      oninput: () => {
        const volume = Number(this.slider.value) / 100;
        actions.volume(volume);
        if (volume > 0 && this.now.silent) actions.sound(true);
        this.show();
      },
    });
    this.slider.style.setProperty('--start', String(VOLUME.start));
    this.on = el('input', {
      id: 'sound-on', type: 'checkbox', role: 'switch',
      onchange: () => {
        actions.sound(this.on.checked);
        this.show();
      },
    });
    this.root = el('div', { class: 'dial sound' }, el('label', { for: 'sound-on' }, 'Sound'), this.slider, this.on);
    this.show();
  }

  /** Call it as often as you like: the page is only touched when something is different. */
  show(): void {
    const { slider, on, now: { volume, silent } } = this;
    const now = [volume, silent].join();
    if (now === this.shown) return;
    this.shown = now;
    const percent = Math.round(volume * 100);
    if (Number(slider.value) !== percent) slider.value = String(percent);
    slider.setAttribute('aria-valuetext', `${percent} percent`);
    slider.style.setProperty('--at', String(volume));
    on.checked = !silent;
    this.root.classList.toggle('off', silent);
  }
}
