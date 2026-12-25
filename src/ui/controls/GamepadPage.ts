/** The page about gamepads: a drawing that follows the one in the player's hands, its sliders, and what its buttons do. */
import type { Board } from '../../input/Controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { shakeOnce } from '../../input/Vibration';
import { el, Live } from '../dom';
import { padPrints } from '../prompts';
import { BindingList, type ListActions } from './BindingList';
import { Bindings } from './Bindings';
import { Doing } from './Doing';
import { dialsOn } from './dialTexts';
import { PadDrawing } from './PadDrawing';
import { dialSlider } from './Slider';

const NONE = 'No gamepad yet. Plug it in or pair it, then press any button on it.';
const STRANGE = 'The browser does not know this gamepad. Show the game what does what:';
export const FORBIDDEN = 'This page may not see what is plugged in. Try the game in a tab of its own, or in another browser.';

/** Why the gamepad keeps still, whatever the slider says. */
function stillness(pad: Gamepad | null): string {
  if (!pad || pad.vibrationActuator) return '';
  return 'vibrationActuator' in pad ? 'This gamepad cannot vibrate.' : 'This browser cannot make gamepads vibrate. Chrome and Edge can.';
}

export interface PageActions extends ListActions {
  /** One thing after the other is asked for that a gamepad has to be good for. */
  setUp(): void;
  /** The player wants to press everything without the menu reacting to it. */
  tryOut(): void;
  /** The browser takes the thing for something else than it is. */
  declare(device: Device, kind: Device['kind']): void;
}

export class GamepadPage {
  readonly kind = 'pad';
  readonly bindings: Bindings;
  readonly list: BindingList;
  readonly content: HTMLElement[];
  private readonly picture = new PadDrawing();
  private readonly doing: Doing;
  /** Of a gamepad that is not like all others. */
  private readonly name = new Live(el('h3'));
  private readonly note = new Live(el('p', { class: 'note', role: 'status' }));
  private readonly choices: HTMLElement;
  private readonly setUp: HTMLButtonElement;
  private readonly band: HTMLElement;
  private readonly side: HTMLElement;
  private readonly vibration: HTMLElement;
  private readonly still = new Live(el('p'));
  /** What the slider for the vibration said in the last frame. */
  private strength: number;
  /** The one that was used last. */
  private last = -1;

  constructor(private readonly input: Input, actions: PageActions) {
    const { controls, devices } = input;
    const dials = dialsOn('gamepad');
    this.bindings = new Bindings(controls, 'button', () => this.boards, dials);
    this.list = new BindingList(this.bindings, 1, 'button', actions);
    this.doing = new Doing(input, 'pad');
    devices.events.on('down', ({ device }) => { if (device.kind === 'pad') this.last = device.index; });
    this.setUp = el('button', { class: 'button outline small', type: 'button', onclick: () => actions.setUp() }, 'Set it up step by step');
    this.choices = el('div', { class: 'choices' }, this.setUp,
      el('button', { class: 'button outline small', type: 'button', onclick: () => actions.tryOut() }, 'Try it out'),
      el('button', { class: 'button outline small', type: 'button', onclick: () => { if (this.device) actions.declare(this.device, 'wheel'); } }, 'This is a steering wheel'));
    this.side = el('div', { class: 'device' }, this.name.node, this.picture.node);
    const sliders = dials.map((name) => dialSlider(name, controls));
    this.vibration = sliders[dials.indexOf('vibration')]!;
    this.vibration.append(this.still.node);
    this.strength = controls.dial('vibration');
    this.band = el('div', { class: 'band' }, this.side, el('div', { class: 'feel' }, this.note.node, ...sliders, this.choices, this.doing.node));
    this.content = [this.band, this.list.node];
  }

  /** The button for that gets the focus. */
  focus(): void {
    this.setUp.focus({ preventScroll: true });
  }

  /** All that are plugged in. Those with the usual buttons share one board. */
  private get pads(): Device[] {
    return this.input.devices.list.filter((d) => d.kind === 'pad');
  }

  private get device(): Device | undefined {
    const { pads } = this;
    return pads.find((d) => d.index === this.last) ?? pads[0];
  }

  /** There is one, so buttons can be changed. */
  get present(): boolean {
    return this.pads.length > 0;
  }

  /** Something on it is being pressed or moved. */
  get busy(): boolean {
    return this.doing.busy;
  }

  /** Without one, the page shows what it would do. */
  private get boards(): Board[] {
    const boards = new Set(this.pads.map((d) => d.board));
    return boards.size ? [...boards] : ['pad'];
  }

  /** Once per frame while the page is open. */
  update(dt: number): void {
    const { device } = this;
    const { devices } = this.input;
    const pad = device ? devices.gamepad(device) : null;
    const usual = device?.board === 'pad'; // of any other nobody knows where its buttons are, so the drawing cannot follow it
    this.name.text(device?.name ?? '');
    this.name.hide(!device || usual);
    const note = !device ? (devices.allowed ? NONE : FORBIDDEN) : device.note ?? (device.ready ? '' : STRANGE);
    this.note.text(note);
    this.note.hide(!note);
    this.choices.hidden = !device;
    this.setUp.hidden = usual;
    this.setUp.classList.toggle('primary', note === STRANGE);
    this.band.classList.toggle('unknown', note === STRANGE);
    this.side.classList.toggle('absent', !usual);
    this.picture.look(padPrints());
    const pointed = this.list.pointed;
    this.picture.update(usual ? pad : null, new Set(pointed ? this.bindings.placesOf(pointed).map(({ code }) => code) : []));
    this.shake(pad);
    this.doing.update(dt);
    this.list.light((action) => this.doing.does(action));
  }

  /** Moving the slider lets the gamepad shake a little, if it can. */
  private shake(pad: Gamepad | null): void {
    const still = stillness(pad);
    this.still.text(still);
    this.still.hide(!still);
    this.vibration.querySelector('input')!.disabled = still !== '';
    const strength = this.input.controls.dial('vibration');
    if (strength !== this.strength) shakeOnce(pad, strength);
    this.strength = strength;
  }
}
