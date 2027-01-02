/** The page about steering wheels and pedals: a drawing that follows them, their sliders, what their buttons do, and the way to the assistant. */
import type { Action } from '../../config/controls';
import type { Board } from '../../input/Controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import type { Motor, Trouble } from '../../input/WheelForce';
import { el, Live } from '../dom';
import { BindingList } from './BindingList';
import { Bindings, type Setting } from './Bindings';
import { Doing } from './Doing';
import { dialsOn } from './dialTexts';
import { FORBIDDEN, type PageActions } from './GamepadPage';
import { dialSlider, Slider } from './Slider';
import { ROTATION, WheelAssistant } from './WheelAssistant';
import { WheelDrawing } from './WheelDrawing';

const NONE = 'No steering wheel yet. Plug it in, then press any button on it. If your pedals have a plug of their own, press each pedal once. '
  + 'If nothing happens, start your wheel\'s own software, such as Logitech G HUB, then plug the wheel in again.';
const strange = (name: string): string => `The game does not know yet what is what on the ${name}. Show it:`;
const guessed = (degrees: number): string => `The game can only guess how far your wheel turns: ${degrees}°. Let it find out, or move the slider:`;
/** A wheel that lies on the desk moves by less than this, degrees. */
const TREMBLES = 3;
/** What helps if a pedal does less than it should, and what people with a wheel will look for in vain. */
const PEDALS = 'If full gas or full braking never comes, set it up step by step. That also finds out how far your pedals go.';
const CLUTCH = 'A clutch pedal is not used.';
/** The 4x4s have more switches than a small wheel has buttons. */
const SWITCHES = 'Driving a 4x4? Give drive, lockers, tire pressure and the winch a button in the list below. Too few buttons? Hold a free one and press another: the two together work like one more.';
const NO_WIRE = 'Your wheel does not push back here: browsers cannot do that. The Windows version of this game can. ';
/** What the page says about the motor of the wheel, where there is a way to it. */
const PUSHES: Record<Exclude<Motor, 'no wire'>, string> = {
  looking: 'Looking for the motor of your wheel.',
  none: "This wheel does not push back. If it should: switch its base on, close other games, and start the wheel's own software, such as MOZA Pit House.",
  new: 'Your wheel can push back. Let go of it, then switch the feedback on: it turns a little to both sides, so that the game knows which way its motor works.',
  trying: 'Hands off: your wheel is turning a little.',
  ready: 'Your wheel pushes back. If it runs to one side by itself, reverse it.',
};
/** Also for the menu: WheelNews.ts. */
export const TROUBLES: Record<NonNullable<Trouble>, string> = {
  still: "The wheel did not move. Is its base switched on? In MOZA Pit House, Horizon compatibility mode has to be off, and the strength of the feedback above 0.",
  busy: 'Let go of the wheel, wait until it stands still, then try once more.',
  gone: 'The wheel was not there any more. Plug it in again, then try once more.',
  taken: 'Another program holds the motor of your wheel. Close other games and simulators; MOZA Pit House may stay open.',
};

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
  private readonly pedals = el('p', { class: 'limits' }, PEDALS);
  private readonly switches = el('p', { class: 'worth' }, SWITCHES);
  /** About the motor: what it does, and the button that switches it on. */
  private readonly pushes = new Live(el('p', { role: 'status' }));
  private readonly tryOut: HTMLButtonElement;
  private readonly reverse: HTMLButtonElement;
  private readonly tryWord = new Live(el('span', {}, 'Switch the feedback on'));
  private readonly strength: HTMLElement[];
  private last = -1;

  /** Where the steering wheel was when it last moved, and whether it moves. */
  private turned = 0;
  private turning = false;

  /** `changed`: the assistant has come or gone. `ready`: it has set up the wheel, or only pedals. */
  constructor(private readonly input: Input, actions: PageActions, private readonly changed: () => void, ready: (what: 'wheel' | 'pedals') => void) {
    const { controls, devices } = input;
    const dials = dialsOn('wheel');
    const rotationOf = ({ id }: Device): Setting => ({
      now: () => devices.rotation(id), first: () => devices.firstRotation(id), set: (degrees) => controls.setDevice(id, { rotation: degrees }),
    });
    this.bindings = new Bindings(controls, 'button', () => this.boards, dials, () => (this.steers ? [rotationOf(this.steers)] : []));
    this.list = new BindingList(this.bindings, 1, 'button', actions);
    this.doing = new Doing(input, 'wheel');
    devices.events.on('down', ({ device }) => { if (device.kind === 'wheel') this.last = device.index; });
    this.rotation = new Slider(ROTATION.text, ROTATION.scale, (degrees) => { if (this.steers) rotationOf(this.steers).set(degrees); });
    this.assistant = new WheelAssistant(input, (saved) => {
      this.showAssistant(false);
      if (saved) ready(this.steers ? 'wheel' : 'pedals');
    });
    this.setUp = el('button', { class: 'button outline small', type: 'button', onclick: () => this.showAssistant(true) }, 'Set it up step by step');
    this.tryOut = el('button', { class: 'button small', type: 'button', onclick: () => input.force.tryOut() }, this.tryWord.node);
    this.reverse = el('button', { class: 'button outline small', type: 'button', title: 'If the wheel runs to one side by itself instead of coming back', onclick: () => input.force.reverse() }, 'Reverse it');
    const sliders = dials.map((name) => dialSlider(name, controls));
    this.strength = (['wheelForce', 'wheelStiffness', 'roadFeel'] as const).map((name) => sliders[dials.indexOf(name)]!);
    this.choices = el('div', { class: 'choices' }, this.setUp,
      el('button', { class: 'button outline small', type: 'button', onclick: () => actions.tryOut() }, 'Try it out'),
      el('button', { class: 'button outline small', type: 'button', onclick: () => { if (this.device) actions.declare(this.device, 'pad'); } }, 'This is a gamepad'));
    this.side = el('div', { class: 'band' },
      el('div', { class: 'device' }, this.name.node, this.picture.node, this.picture.angle.node, this.switches),
      el('div', { class: 'feel' }, this.note.node, el('div', { class: 'motor' }, this.pushes.node, this.tryOut, this.reverse), this.rotation.node, ...sliders,
        this.choices, this.pedals, el('p', { class: 'limits' }, (input.force.motor === 'no wire' ? NO_WIRE : '') + CLUTCH), this.doing.node));
    this.content = [this.assistant.node, this.side, this.list.node];
  }

  /** The assistant takes the place of everything else on the page. */
  showAssistant(on: boolean): void {
    this.side.hidden = this.list.node.hidden = on;
    this.assistant.open(on);
    if (!on) this.focus();
    this.changed();
  }

  /** The player has just said that this is a wheel. Mostly only the player knows how far it turns, and which of its buttons are paddles: then it is set up. */
  greet(): boolean {
    const { setUp } = this.advice;
    if (setUp) this.showAssistant(true);
    return setUp;
  }

  /** The button for the assistant gets the focus. */
  focus(): void {
    this.setUp.focus({ preventScroll: true });
  }

  /** What the player should know about the wheel and its pedals, and whether the assistant is what helps. */
  private get advice(): { text: string; setUp: boolean } {
    const { parts, steers, input: { devices } } = this;
    const unknown = parts.filter((d) => !d.ready);
    const text = (unknown.find((d) => d.note) ?? (unknown.length ? null : parts.find((d) => d.note)))?.note;
    if (!parts.length) return { text: devices.allowed ? NONE : FORBIDDEN, setUp: false };
    if (text) return { text, setUp: false };
    if (unknown[0]) return { text: strange(unknown[0].name), setUp: true };
    return steers && devices.isGuessed(steers.id) ? { text: guessed(devices.rotation(steers.id)), setUp: true } : { text: '', setUp: false };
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

  /** `there`: a steering wheel is plugged in. */
  private showMotor(there: boolean): void {
    const { motor, trouble } = this.input.force;
    this.pushes.node.parentElement!.hidden = !there || motor === 'no wire';
    for (const slider of this.strength) slider.hidden = motor === 'no wire';
    if (motor === 'no wire') return;
    this.pushes.text(trouble && motor !== 'trying' ? TROUBLES[trouble] : PUSHES[motor]);
    this.tryOut.hidden = motor !== 'new' && motor !== 'ready';
    this.reverse.hidden = motor !== 'ready';
    this.tryWord.text(motor === 'ready' ? 'Try it again' : 'Switch the feedback on');
    this.tryOut.classList.toggle('primary', motor === 'new');
    this.tryOut.classList.toggle('outline', motor !== 'new');
  }

  update(dt: number): void {
    if (this.assistant.isOpen) {
      this.assistant.update(dt);
      return;
    }
    const { device, steers, parts } = this;
    this.name.text(parts.length ? parts.map((d) => d.name).join(' + ') : 'Steering wheel and pedals');
    this.side.classList.toggle('absent', !steers); // the drawing could not follow it
    this.list.node.hidden = !device;
    this.choices.hidden = this.pedals.hidden = this.switches.hidden = !device;
    this.rotation.node.hidden = !steers;
    const { devices } = this.input;
    const degrees = steers ? devices.rotation(steers.id) : ROTATION.scale.start;
    if (steers) this.rotation.mark(devices.firstRotation(steers.id));
    this.rotation.show({ value: degrees });
    const { text, setUp } = this.advice;
    this.note.text(text);
    this.note.hide(!text);
    this.note.node.classList.toggle('warns', !!device && !setUp); // there is no button for what has to be done
    this.setUp.classList.toggle('primary', setUp);
    this.side.classList.toggle('unknown', setUp);
    this.showMotor(!!steers);
    const turned = ((this.way('right') - this.way('left')) * degrees) / 2;
    this.turning = Math.abs(turned - this.turned) > TREMBLES;
    if (this.turning) this.turned = turned;
    this.picture.update(turned, this.way('throttle'), this.way('brake'));
    this.doing.update(dt);
    this.list.light((action) => this.doing.does(action));
  }
}
