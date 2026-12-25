/** Shows the player, one step at a time, how to show the game a steering wheel that it does not know. What it finds out is in src/input/WheelSetup.ts. */
import type { Input } from '../../input/Input';
import { WheelSetup, type SetupStep } from '../../input/WheelSetup';
import { Bar } from '../Bar';
import { el, Live } from '../dom';
import { Slider, type Scale, type SliderText } from './Slider';
import { WheelDrawing } from './WheelDrawing';

/** How far a steering wheel can turn. No browser tells, and most wheels can be set to different values. */
export const ROTATION: { text: SliderText; scale: Scale } = {
  text: { name: 'How far it turns', ends: ['180°', '2520°'], says: "From one end to the other, as set in its maker's software.", show: (value) => `${Math.round(value)}°` },
  scale: { least: 180, most: 2520, step: 30, start: 900 },
};

/** The steps in their order, and how the drawing shows what to do: how far the wheel is turned, degrees, and which pedal is down. */
const STEPS: Record<SetupStep, { number: number; turned?: number; pedal?: 'gas' | 'brake' }> = {
  rest: { number: 1 }, left: { number: 2, turned: -90 }, right: { number: 3, turned: 90 }, throttle: { number: 4, pedal: 'gas' }, brake: { number: 5, pedal: 'brake' },
  shiftUp: { number: 6 }, shiftDown: { number: 7 }, done: { number: 8 },
};
const COUNT = STEPS.done.number - 1;
/** Steps for something that not every wheel has, and what the button says that leaves them out. */
const OPTIONAL: Partial<Record<SetupStep, string>> = {
  throttle: 'There is no such pedal', brake: 'There is no such pedal', shiftUp: 'There is no such button', shiftDown: 'There is no such button',
};

export class WheelAssistant {
  readonly node: HTMLElement;
  isOpen = false;
  private setup: WheelSetup | null = null;
  private readonly picture = new WheelDrawing();
  private readonly bar = new Bar('way');
  private readonly number = new Live(el('p', { class: 'step-number' }));
  private readonly ask = new Live(el('p', { class: 'step', role: 'status' }));
  private readonly trouble = new Live(el('p', { class: 'trouble', role: 'status' }));
  private readonly skip = el('button', { class: 'button outline', type: 'button', onclick: () => this.setup?.skip() });
  private readonly keep = el('button', { class: 'button primary', type: 'button', onclick: () => this.save() }, 'Keep it');
  private readonly again = el('button', { class: 'button outline', type: 'button', onclick: () => this.setup?.restart() }, 'Start over');
  private readonly cancel = el('button', { class: 'button outline', type: 'button', onclick: () => this.close(false) }, 'Cancel');
  private readonly rotation = new Slider(ROTATION.text, ROTATION.scale, (degrees) => { if (this.setup) this.setup.rotation = degrees; });
  private at: SetupStep | null = null;

  /** `close` is told whether the player has kept what was found out. */
  constructor(private readonly input: Input, private readonly close: (saved: boolean) => void) {
    this.node = el('div', { class: 'assistant', hidden: true },
      el('h3', {}, 'Set up your steering wheel'), this.number.node, this.ask.node, this.picture.node, this.bar.node, this.trouble.node, this.rotation.node,
      el('div', { class: 'ways-on' }, this.keep, this.skip, this.again, this.cancel));
  }

  open(on: boolean): void {
    this.isOpen = on;
    this.node.hidden = !on;
    this.setup = on ? new WheelSetup(this.input.devices, this.input.controls) : null;
    this.at = null;
    if (!on) return;
    this.show();
    this.cancel.focus({ preventScroll: true });
  }

  private save(): void {
    this.setup?.save();
    this.close(true);
  }

  /** Once per frame. */
  update(dt: number): void {
    this.setup?.update(dt);
    this.show();
  }

  private show(): void {
    const { setup } = this;
    if (!setup) return;
    const { step } = setup;
    this.ask.text(setup.ask);
    this.trouble.text(setup.trouble ?? '');
    this.bar.show(setup.amount);
    if (step === 'done') this.rotation.show(setup.rotation);
    if (step === this.at) return;
    this.at = step;
    const done = step === 'done';
    this.number.text(done ? 'Done' : `Step ${STEPS[step].number} of ${COUNT}`);
    const { turned = 0, pedal } = STEPS[step];
    this.picture.ask(turned < 0 ? 'left' : turned > 0 ? 'right' : pedal ?? null);
    this.picture.update(turned, Number(pedal === 'gas'), Number(pedal === 'brake'));
    this.skip.textContent = OPTIONAL[step] ?? '';
    this.skip.hidden = !OPTIONAL[step];
    this.keep.hidden = this.rotation.node.hidden = !done;
    this.bar.node.hidden = done;
    if (done) this.keep.focus({ preventScroll: true });
    else if (!document.activeElement?.checkVisibility()) this.cancel.focus({ preventScroll: true });
  }
}
