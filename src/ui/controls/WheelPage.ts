/** The page about steering wheels and pedals: a drawing that follows them, their sliders, what their buttons do, and the way to the assistant. */
import type { Action } from '../../config/controls';
import type { Board } from '../../input/Controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { el, Live } from '../dom';
import { BindingList } from './BindingList';
import { Bindings } from './Bindings';
import { Doing } from './Doing';
import { dialsOn } from './dialTexts';
import { FORBIDDEN, type PageActions } from './GamepadPage';
import { dialSlider, Slider } from './Slider';
import { ROTATION, WheelAssistant } from './WheelAssistant';
import { WheelDrawing } from './WheelDrawing';

const NONE = 'No steering wheel yet. Plug it in, then press any button on it. If your pedals have a plug of their own, press each pedal once.';
const STRANGE = 'The game does not know this one yet. Show it what is what:';
/** A wheel that lies on the desk moves by less than this, degrees. */
const TREMBLES = 3;
/** What people with a wheel will look for in vain. */
const LIMITS = 'Your wheel will not push back: browsers have no common way to do that. A clutch pedal is not used.';

export class WheelPage {
  readonly kind = 'wheel';
  readonly bindings: Bindings;
  readonly list: BindingList;
  readonly content: HTMLElement[];
  readonly assistant: WheelAssistant;
  private readonly picture = new WheelDrawing();
  private readonly doing: Doing;
  private readonly name = new Live(el('h3'));
  private readonly note = new Live(el('p', { class: 'note', role: 'status' }));
  private readonly rotation: Slider;
  private readonly choices: HTMLElement;
  private readonly side: HTMLElement;
  private readonly setUp: HTMLButtonElement;
  private last = -1;

  /** Where the steering wheel was when it last moved, and whether it moves. */
  private turned = 0;
  private turning = false;

  /** `changed`: the assistant has come or gone. `ready`: it has set up the wheel. */
  constructor(private readonly input: Input, actions: PageActions, private readonly changed: () => void, ready: () => void) {
    const { controls, devices } = input;
    const dials = dialsOn('wheel');
    this.bindings = new Bindings(controls, 'button', () => this.boards, dials);
    this.list = new BindingList(this.bindings, 1, 'button', actions);
    this.doing = new Doing(input, 'wheel');
    devices.events.on('down', ({ device }) => { if (device.kind === 'wheel') this.last = device.index; });
    this.rotation = new Slider(ROTATION.text, ROTATION.scale, (degrees) => {
      const { steers } = this;
      if (steers) controls.setDevice(steers.id, { rotation: degrees });
    });
    this.assistant = new WheelAssistant(input, (saved) => {
      this.showAssistant(false);
      if (saved) ready();
    });
    this.setUp = el('button', { class: 'button outline small', type: 'button', onclick: () => this.showAssistant(true) }, 'Set it up step by step');
    this.choices = el('div', { class: 'choices' }, this.setUp,
      el('button', { class: 'button outline small', type: 'button', onclick: () => actions.tryOut() }, 'Try it out'),
      el('button', { class: 'button outline small', type: 'button', onclick: () => { if (this.device) actions.declare(this.device, 'pad'); } }, 'This is a gamepad'));
    this.side = el('div', { class: 'band' },
      el('div', { class: 'device' }, this.name.node, this.picture.node, this.picture.angle.node),
      el('div', { class: 'feel' }, this.note.node, this.rotation.node, ...dials.map((name) => dialSlider(name, controls)),
        this.choices, el('p', { class: 'limits' }, LIMITS), this.doing.node));
    this.content = [this.assistant.node, this.side, this.list.node];
  }

  /** The assistant takes the place of everything else on the page. */
  showAssistant(on: boolean): void {
    this.assistant.open(on);
    this.side.hidden = this.list.node.hidden = on;
    if (!on) this.setUp.focus({ preventScroll: true });
    this.changed();
  }

  /** The wheel, and pedals that have a plug of their own. Each only once, though some wheels are in the browser's list twice. */
  private get parts(): Device[] {
    return this.input.devices.boards.filter((d) => d.kind === 'wheel');
  }

  private get device(): Device | undefined {
    const { parts } = this;
    return this.steers ?? parts.find((d) => d.index === this.last) ?? parts[0];
  }

  /** The one that is turned. */
  private get steers(): Device | undefined {
    return this.parts.find((d) => this.input.controls.of(d.board).left.length > 0);
  }

  get present(): boolean {
    return this.parts.length > 0;
  }

  /** Something is being pressed, or the wheel is being turned. */
  get busy(): boolean {
    return this.doing.busy || this.turning;
  }

  private get boards(): Board[] {
    return this.parts.map((d) => d.board);
  }

  private way(action: Action): number {
    return Math.max(0, ...this.bindings.placesOf(action).map(({ board, code }) => this.input.devices.read(board, code)));
  }

  update(dt: number): void {
    if (this.assistant.isOpen) {
      this.assistant.update(dt);
      return;
    }
    const { device, steers, parts } = this;
    this.name.text(parts.length ? parts.map((d) => d.name).join(' + ') : 'Steering wheel and pedals');
    this.side.classList.toggle('absent', !device);
    this.list.node.hidden = !device;
    this.choices.hidden = !device;
    this.rotation.node.hidden = !steers;
    const degrees = steers ? this.input.devices.rotation(steers.id) : ROTATION.scale.start;
    this.rotation.show(degrees);
    const note = !device ? (this.input.devices.allowed ? NONE : FORBIDDEN) : device.ready ? parts.find((d) => d.note)?.note ?? '' : STRANGE;
    this.note.text(note);
    this.note.hide(!note);
    this.setUp.classList.toggle('primary', !!device && !device.ready);
    this.side.classList.toggle('unknown', !!device && !device.ready);
    const turned = ((this.way('right') - this.way('left')) * degrees) / 2;
    this.turning = Math.abs(turned - this.turned) > TREMBLES;
    if (this.turning) this.turned = turned;
    this.picture.update(turned, this.way('throttle'), this.way('brake'));
    this.doing.update(dt);
    this.list.light((action) => this.doing.does(action));
  }
}
