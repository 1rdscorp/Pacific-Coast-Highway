/** Shows the player, step by step, how to show the game a steering wheel or pedals that it does not know. What it finds out is in src/input/WheelSetup.ts. */
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { WheelSetup, type SetupStep } from '../../input/WheelSetup';
import { Bar } from '../Bar';
import { el, Live } from '../dom';
import { commandOf, isPrinted } from '../menuButtons';
import { Slider, type Scale, type SliderText } from './Slider';
import { WheelDrawing } from './WheelDrawing';

/** How far a steering wheel can turn. No browser tells, and most wheels can be set to different values. */
export const ROTATION: { text: SliderText; scale: Scale } = {
  text: { name: 'How far it turns', ends: ['180°', '2520°'], says: "From one end to the other, as set in its maker's software.", show: (value) => `${Math.round(value)}°` },
  scale: { least: 180, most: 2520, step: 30, start: 900 },
};

/** How the drawing shows what to do: how far the wheel is turned, degrees, and which pedal is down. */
const DRAWN: Partial<Record<SetupStep, { turned?: number; pedal?: 'gas' | 'brake' }>> = {
  left: { turned: -90 }, right: { turned: 90 }, throttle: { pedal: 'gas' }, brake: { pedal: 'brake' },
};
/** Steps for something that not every wheel has, and what the button says that leaves them out. */
const OPTIONAL: Partial<Record<SetupStep, string>> = {
  throttle: 'There is no such pedal', brake: 'There is no such pedal',
  shiftUp: 'There is no such button', shiftDown: 'There is no such button', pause: 'No menu button',
};

export class WheelAssistant {
  readonly node: HTMLElement;
  private setup: WheelSetup | null = null;
  private readonly picture = new WheelDrawing();
  private readonly bar = new Bar('way');
  private readonly number = new Live(el('p', { class: 'step-number' }));
  private readonly ask = new Live(el('p', { class: 'step', role: 'status' }));
  private readonly trouble = new Live(el('p', { class: 'trouble', role: 'status' }));
  private readonly none = new Live(el('span'));
  private readonly wait = new Live(el('small', { 'aria-live': 'off' }));
  private readonly skip = el('button', { class: 'button outline', type: 'button', onclick: () => this.setup?.skip() }, this.none.node, ' ', this.wait.node);
  private readonly keep = el('button', { class: 'button primary', type: 'button', onclick: () => this.save() }, 'Keep it');
  private readonly before = el('button', { class: 'button outline', type: 'button', onclick: () => this.back() }, 'Back');
  private readonly cancel = el('button', { class: 'button outline', type: 'button', onclick: () => this.close(false) }, 'Cancel');
  private readonly rotation = new Slider(ROTATION.text, ROTATION.scale, (degrees) => { if (this.setup) this.setup.rotation = degrees; });
  private at: SetupStep | null = null;

  /** `close` is told whether the player has kept what was found out. */
  constructor(private readonly input: Input, private readonly close: (saved: boolean) => void) {
    this.node = el('div', { class: 'assistant', hidden: true },
      el('div', { class: 'title' }, el('h3', {}, 'Set up your wheel and pedals'), this.number.node), this.ask.node, this.trouble.node,
      el('div', { class: 'look' }, this.picture.node, this.picture.angle.node), this.bar.node, this.rotation.node,
      el('div', { class: 'ways-on' }, this.keep, this.skip, this.before, this.cancel));
  }

  get isOpen(): boolean {
    return this.setup !== null;
  }

  /**
   * The menu must not take this for a command. It is the answer to what is asked, or whoever turns the wheel has touched a button and could not know what
   * that does. What it does is printed on some buttons. The others only work once the player has waited in vain, and at the end.
   */
  ignores(device: Device, part: string): boolean {
    const { setup, input: { devices } } = this;
    if (!setup?.concerns(device)) return false;
    const command = commandOf(devices, device, part);
    if (setup.wantsButtons || command === 'next' || command === 'previous') return true;
    return setup.step !== 'done' && !setup.waitsInVain && !isPrinted(devices, device, part);
  }

  open(on: boolean): void {
    const { devices, controls } = this.input;
    this.node.hidden = !on;
    const needed = (device: Device, part: string): boolean => commandOf(devices, device, part) !== null;
    this.setup = on ? new WheelSetup(devices, controls, needed, (device, part) => this.ignores(device, part)) : null;
    this.at = null;
    this.show();
  }

  /** One step back, or out of here from the first one. */
  back(): void {
    const { setup, before } = this;
    if (!setup?.back()) return this.close(false);
    this.turnTo(setup.step);
    before.focus({ preventScroll: true }); // for one more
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
    const { step, steps, wait, missing } = setup;
    const done = step === 'done';
    this.number.text(done ? 'Done' : `Step ${steps.indexOf(step) + 1} of ${steps.length - 1}`);
    this.ask.text(setup.ask);
    this.trouble.text((done ? missing && `Left out: ${missing}.` : setup.trouble) ?? '');
    this.bar.show(setup.amount);
    if (wait !== null) this.wait.text(`or wait ${Math.ceil(wait)} seconds`);
    if (step !== this.at) this.turnTo(step);
    if (!done) return;
    const { turned, gas, brake } = setup.now;
    this.picture.update(turned, gas, brake);
    this.rotation.show({ value: setup.rotation });
  }

  private turnTo(step: SetupStep): void {
    this.at = step;
    const { wantsButtons, steers, rotation } = this.setup!;
    const { turned = 0, pedal } = DRAWN[step] ?? {};
    const done = step === 'done';
    this.node.classList.toggle('done', done);
    this.picture.ask(turned < 0 ? 'left' : turned > 0 ? 'right' : pedal ?? null);
    this.picture.update(turned, Number(pedal === 'gas'), Number(pedal === 'brake'));
    this.none.text(OPTIONAL[step] ?? '');
    this.skip.hidden = !OPTIONAL[step];
    this.before.hidden = step === 'rest';
    this.keep.hidden = !done;
    this.rotation.node.hidden = !done || !steers;
    this.picture.angle.hide(!steers); // pedals alone do not stand straight ahead
    this.bar.node.hidden = done || wantsButtons;
    if (done) this.rotation.mark(rotation); // what it has found out, before the player puts it right
    // never on the last one unless it is the only one: whoever presses Enter too early would lose everything
    [this.keep, this.skip, this.before, this.cancel].find((button) => !button.hidden)!.focus({ preventScroll: true });
  }
}
