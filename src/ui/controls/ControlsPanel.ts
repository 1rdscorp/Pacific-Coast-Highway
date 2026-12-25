/**
 * The controls screen: what every key and button does, how sensitive everything is, and how a steering wheel is set up. It has a page for each
 * device and one for the view. This file is what they have in common: which of them is open, and what is asked and told in the line under the tabs.
 */
import type { Action } from '../../config/controls';
import { MENU_KEY } from '../../input/Controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { el } from '../dom';
import { inHand, prompts, wayBack } from '../prompts';
import { TabbedPanel } from '../TabbedPanel';
import { step } from '../walk';
import { BindingList } from './BindingList';
import { Bindings, type News } from './Bindings';
import { dialsOn } from './dialTexts';
import { GamepadPage } from './GamepadPage';
import { Question, type Answer, type BoardPage, type Spot } from './Question';
import { dialSlider } from './Slider';
import { StatusLine } from './StatusLine';
import { ViewPage } from './ViewPage';
import { WheelPage } from './WheelPage';

const PAGES = { keys: 'Keyboard', pad: 'Gamepad', wheel: 'Wheel', view: 'View' };
type PageId = keyof typeof PAGES;

/** Trying out a gamepad is over when it has been let go for so long, seconds. */
const TRIED = 4;
/** What a gamepad has to be good for first, if the browser does not know it. */
const FIRST: readonly Action[] = ['throttle', 'brake', 'left', 'right', 'pause'];

export interface ControlsActions {
  close(): void;
  /** Shows the view from the driver's seat behind the panel, or what was there before. Tells whether that can be seen now. */
  seat(on: boolean): boolean;
}

export class ControlsPanel {
  private readonly frame: TabbedPanel;
  private readonly keys: BoardPage;
  private readonly pad: GamepadPage;
  private readonly wheel: WheelPage;
  private readonly view: ViewPage;
  private readonly reset = el('button', { class: 'button outline small', type: 'button', onclick: () => this.resetPage() }, 'Reset this page');
  private readonly lost = el('p', { class: 'lost' }, 'This browser does not keep settings: they are gone when you close the page.');
  private readonly closeButton: HTMLButtonElement;
  private readonly line: StatusLine;
  private readonly question: Question;
  /** What was changed last. After Undo the focus goes there. */
  private changed: Spot | null = null;
  /** While a gamepad is set up: what is asked for next. Otherwise null. */
  private queue: readonly Action[] | null = null;
  /** The player tries out a gamepad or wheel, and the menu holds still: so many seconds are left until it reacts again. Otherwise null. */
  private trying: number | null = null;
  /** Devices that were there when the screen was open. */
  private readonly seen = new Set<string>();

  constructor(private readonly input: Input, view: HTMLCanvasElement, actions: ControlsActions) {
    const { controls, devices } = input;
    const on = (page: () => BoardPage) => ({
      change: (action: Action, slot: number) => this.ask({ page: page(), action, slot }),
      clear: (action: Action, slot: number) => this.answer({ page: page(), action, slot }, 'none'),
      reset: (action: Action) => {
        this.changed = { page: page(), action, slot: 0 };
        this.tell(page().bindings.reset(action));
      },
      setUp: () => this.askInTurn(FIRST),
      tryOut: () => this.tryOut(),
      declare: (device: Device, kind: Device['kind']) => {
        if (kind === 'wheel') devices.suppose(device);
        this.frame.goTo(PAGES[kind]); // that is where it is found from now on
        if (kind === 'pad' || !this.wheel.greet()) devices.declare(device, kind);
      },
    });
    const keys = new Bindings(controls, 'key', () => ['keys'], dialsOn('keyboard'));
    this.keys = { kind: 'keys', bindings: keys, list: new BindingList(keys, 2, 'key', on(() => this.keys)) };
    this.pad = new GamepadPage(input, on(() => this.pad));
    this.wheel = new WheelPage(input, on(() => this.wheel), () => this.assisted(), (what) => this.ready(what));
    this.view = new ViewPage(input, view, actions.seat);
    this.line = new StatusLine(() => {
      const { changed } = this;
      if (changed) changed.page.list.focus(changed.action, changed.slot);
      else this.reset.focus();
    });
    this.question = new Question(devices, this.line, (spot, answer) => this.answer(spot, answer));
    this.line.node.append(this.question.clear, this.reset);
    this.closeButton = el('button', { class: 'button outline', type: 'button', onclick: () => actions.close() }, 'Close', wayBack('pause'));
    this.frame = new TabbedPanel('controls', 'Controls', [
      { name: PAGES.keys, content: [el('div', { class: 'dials-row' }, ...dialsOn('keyboard').map((name) => dialSlider(name, controls))), this.keys.list.node] },
      { name: PAGES.pad, content: this.pad.content },
      { name: PAGES.wheel, rest: ' and pedals', content: this.wheel.content },
      { name: PAGES.view, content: this.view.content },
    ], this.closeButton, this.line.node, this.lost);
    this.frame.turned = () => this.turned();
    const { root } = this.frame;
    root.addEventListener('keydown', (e) => this.arrows(e), { capture: true }); // before the tabs take them
    // whoever clicks on something else does not want a new key after all. Not before the button of the mouse comes up again: the line may get shorter,
    // and what was under the mouse would slip away
    root.addEventListener('click', ({ target }) => {
      if (!this.line.node.contains(target as Node) && !(target as Element).closest('.ear')) this.forget();
    }, { capture: true });
    controls.events.on('change', (board) => {
      if (board !== null) return this.refresh();
      this.forget(); // a slider was moved: whatever the line has told before that is over, and so is the way back from it
      this.idle();
      this.showState();
    });
    prompts.on('change', () => this.refresh());
    devices.events.on('change', () => {
      if (this.line.rests) this.idle(); // what one can do here depends on what is plugged in
      this.refresh();
    });
    this.afresh();
  }

  get root(): HTMLElement {
    return this.frame.root;
  }

  /** It waits for a key or a button, or for a button to be let go, or the player tries them all. Nothing else may react to them. */
  get listening(): boolean {
    return this.question.busy || this.trying !== null;
  }

  /** Sticks look around in the view from the driver's seat. */
  get looking(): boolean {
    return this.page === 'view' && this.view.seen;
  }

  /** The assistant for steering wheels is at work. */
  get settingUp(): boolean {
    return this.page === 'wheel' && this.wheel.assistant.isOpen;
  }

  /** What is pressed there on the wheel is no command for the menu. */
  ignores(device: Device, part: string): boolean {
    return this.settingUp && this.wheel.assistant.ignores(device, part);
  }

  /** It opens at the page about what the player has in hand. If that has to be set up, its button for this has the focus. Something new comes first, once. */
  open(): void {
    const { list, latest } = this.input.devices;
    const using = inHand();
    const strange = list.find((d) => !d.ready && (!this.seen.has(d.id) || (d === latest && d.kind === using)));
    for (const { id } of list) this.seen.add(id);
    this.frame.open(PAGES[strange?.kind ?? using]);
    this.turned();
    if (strange && !strange.note) this[strange.kind].focus(); // for what helps
  }

  close(): void {
    this.forget();
    if (this.wheel.assistant.isOpen) this.wheel.showAssistant(false);
    this.frame.close();
    this.view.open(false);
  }

  turn(way: 1 | -1): void {
    this.frame.turn(way);
  }

  /** One step back inside the panel. False if there is none, and the panel can be closed. */
  back(): boolean {
    if (this.question.open || this.trying !== null) this.forget();
    else if (this.settingUp) this.wheel.assistant.back();
    else return false;
    return true;
  }

  private get page(): PageId {
    return (Object.keys(PAGES) as PageId[]).find((id) => PAGES[id] === this.frame.page)!;
  }

  private turned(): void {
    this.forget();
    if (this.page === 'pad' && this.input.devices.supposed !== null) this.wheel.showAssistant(false); // whoever goes back there has a gamepad after all
    this.afresh();
    this.view.open(!this.root.hidden && this.page === 'view');
  }

  /** The assistant for steering wheels has come or gone. A gamepad that was set up as a wheel, but not kept as one, is on its own page again. */
  private assisted(): void {
    if (this.wheel.assistant.isOpen || !this.input.devices.settle()) this.afresh();
    else this.frame.goTo(PAGES.pad);
  }

  /** The page shows something else. */
  private afresh(): void {
    this.idle();
    this.refresh();
  }

  /** Everything on the pages as it is set now. */
  private refresh(): void {
    for (const { list } of [this.keys, this.pad, this.wheel]) list.show();
    this.showState();
  }

  private showState(): void {
    this.reset.disabled = !this[this.page].bindings.changed;
    this.reset.hidden = this.settingUp;
    this.lost.hidden = !this.input.controls.fleeting;
  }

  // ---- changing something

  private ask(spot: Spot): void {
    this.forget();
    const { page, action, slot } = spot;
    if (page.kind !== 'keys' && !this[page.kind].present) return this.tell({ says: ['Plug it in first, then press any button on it.'] });
    if (page.bindings.placesOf(action)[slot]?.code === MENU_KEY) return this.answer(spot, 'none'); // which says why that cannot be
    this.question.ask(spot);
    this.refresh();
  }

  private answer(spot: Spot, answer: Answer): void {
    const { page: { bindings, list }, action, slot } = spot;
    const { queue } = this;
    this.queue = null;
    if (!answer) return this.afresh();
    this.changed = spot;
    this.tell(answer === 'none' ? bindings.take(action, slot) : bindings.give(action, slot, answer));
    list.focus(action, slot);
    if (!queue) return;
    const lost = FIRST.slice(0, -queue.length || undefined).some((a) => !bindings.placesOf(a).length);
    if (!lost) this.askInTurn(queue); // or the line has to say what this was before
  }

  /** Asks for one button after the other on the page for gamepads. */
  private askInTurn(queue: readonly Action[]): void {
    const [action, ...rest] = queue;
    if (!action) return this.ready('gamepad');
    this.ask({ page: this.pad, action, slot: 0 });
    this.queue = rest;
  }

  /** It has been set up. Whoever presses once more leaves, and does not begin all over again. */
  private ready(what: 'wheel' | 'pedals' | 'gamepad'): void {
    this.tell({ says: [what === 'pedals' ? 'Your pedals are ready.' : `Your ${what} is ready. Give its other buttons something to do in the list.`] });
    this.closeButton.focus({ preventScroll: true });
  }

  private tryOut(): void {
    this.trying = TRIED;
    this.line.ask([`Press and move anything: the menu will not react. Let go for ${TRIED} seconds to get back to it.`]);
  }

  /** No new key after all, or enough of trying. */
  private forget(): void {
    if (!this.question.open && this.trying === null) return;
    this.trying = this.queue = null;
    this.question.end();
    this.afresh();
  }

  private resetPage(): void {
    this.forget();
    this.changed = null;
    this.tell(this[this.page].bindings.resetAll());
    this.line.focusUndo();
  }

  // ---- while it is open

  /** A key went down anywhere on the page. Returns whether it was meant for this panel alone. */
  takes(e: KeyboardEvent): boolean {
    const { settingUp, trying } = this;
    if (e.code !== MENU_KEY || (trying === null && !settingUp)) return this.question.takes(e);
    if (e.repeat) return true;
    if (settingUp) this.wheel.showAssistant(false); // from every step. The button of a wheel for going back takes one at a time
    else this.forget();
    return true;
  }

  /** Once per frame while the panel is open, after the devices have been read. */
  update(dt: number): void {
    const { page } = this;
    this.question.update(dt);
    if (page !== 'keys') this[page].update(dt);
    if (this.trying === null || page === 'keys' || page === 'view') return;
    this.trying = this[page].busy ? TRIED : this.trying - dt;
    if (this.trying <= 0) this.forget();
  }

  /** Call right after the game has drawn a frame. */
  paint(): void {
    this.view.paint();
  }

  /** Tells what has happened. */
  private tell(news: News): void {
    this.line.tell(news);
    this.refresh();
  }

  /** Nothing has happened: tells what one can do here. */
  private idle(): void {
    const { page, wheel } = this;
    if (this.settingUp) this.line.rest('One step at a time. Nothing changes until you keep it.');
    else if (page === 'view' || (page === 'wheel' && !wheel.present)) this.line.rest('Everything takes effect at once.');
    else this.line.rest(`Choose a ${page === 'keys' ? 'key to change it, or + to add one' : 'button to change it'}. {delete} takes it away.`);
  }

  /** The arrow keys walk over the lists and from button to button. They pass by the sliders, whose values they would change: the Tab key gets there. */
  private arrows(e: KeyboardEvent): void {
    const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[e.key];
    if (!way || !(e.target as HTMLElement).closest('.page button')) return;
    e.preventDefault();
    step(this.root, way, { over: '.page button' });
  }
}
