/**
 * The controls screen: what every key and button does, how sensitive everything is, and how a steering wheel is set up. It has a page for each
 * device and one for the view. This file is what they have in common: asking for a new key, and the line under the tabs that says what to do
 * and what has happened.
 */
import type { Action } from '../../config/controls';
import { MENU_KEY } from '../../input/Controls';
import type { Device } from '../../input/Devices';
import type { Input } from '../../input/Input';
import { ACTION_NAMES } from '../actionNames';
import { el } from '../dom';
import { cap, inHand, prompts, wayBack, withKeys, type Place } from '../prompts';
import { TabbedPanel } from '../TabbedPanel';
import { step } from '../walk';
import { BindingList } from './BindingList';
import { Bindings, type Said } from './Bindings';
import { dialsOn, type DialPage } from './dialTexts';
import { GamepadPage } from './GamepadPage';
import { whyNotKey, whyNotPart } from './refusals';
import { SeatPicture } from './SeatPicture';
import { dialSlider } from './Slider';
import { WheelPage } from './WheelPage';

const PAGES = { keys: 'Keyboard', pad: 'Gamepad', wheel: 'Wheel', view: 'View' };
type PageId = keyof typeof PAGES;

/** Whoever has only a gamepad in hand gets out of the question by waiting so long, seconds. */
const PATIENCE = 8;
/** Trying out a gamepad is over when it has been let go for so long, seconds. */
const TRIED = 4;
/** A button that has just been given to something counts as let go from here on. */
const RELEASED = 0.35;

/** A page with a list of keys or buttons. */
interface BoardPage { kind: 'keys' | 'pad' | 'wheel'; bindings: Bindings; list: BindingList }
/** One key or button in one of the lists. */
interface Spot { page: BoardPage; action: Action; slot: number }
/** The page waits for a new one there. */
interface Question extends Spot { left: number; heard: Place | null; stop(): void }

/** On a steering wheel these are not buttons. */
const TURN_OR_PRESS: Partial<Record<Action, string>> = {
  left: 'Turn the wheel to the left. ', right: 'Turn the wheel to the right. ',
  throttle: 'Press the gas pedal, then let it go. ', brake: 'Press the brake pedal, then let it go. ',
};

export interface ControlsActions {
  close(): void;
  /** Shows the view from the driver's seat behind the panel, or what was there before. */
  seat(on: boolean): void;
}

export class ControlsPanel {
  private readonly frame: TabbedPanel;
  private readonly pages: Record<'keys' | 'pad' | 'wheel', BoardPage>;
  private readonly pad: GamepadPage;
  private readonly wheel: WheelPage;
  /** Only its sliders can be set back, it has no list. */
  private readonly view: Bindings;
  private readonly seat: SeatPicture;
  private readonly line = el('p', { role: 'status' });
  private readonly undo = el('button', { class: 'button outline small', type: 'button', onclick: () => this.takeBack() }, 'Undo');
  private readonly clear = el('button', { class: 'button outline small', type: 'button', hidden: true, onclick: () => this.clearAsked() });
  private readonly reset = el('button', { class: 'button outline small', type: 'button', onclick: () => this.resetPage() }, 'Reset this page');
  private question: Question | null = null;
  /** What was changed last. After Undo the focus goes there. */
  private changed: Spot | null = null;
  /** A part that has just been given to something, and is still down. Until it is let go it does nothing. */
  private settling: Place | null = null;
  /** The player tries out a gamepad or wheel, and the menu holds still: so many seconds are left until it reacts again. Otherwise null. */
  private trying: number | null = null;
  private showsSeat = false;
  /** Devices that were there when the screen was open. */
  private readonly seen = new Set<string>();

  constructor(private readonly input: Input, view: HTMLCanvasElement, private readonly actions: ControlsActions) {
    const { controls } = input;
    const on = (id: 'keys' | 'pad' | 'wheel') => ({
      change: (action: Action, slot: number) => this.ask({ page: this.pages[id], action, slot }),
      clear: (action: Action, slot: number) => this.take({ page: this.pages[id], action, slot }),
      reset: (action: Action) => {
        this.changed = { page: this.pages[id], action, slot: 0 };
        this.say(this.pages[id].bindings.reset(action));
      },
      tryOut: () => this.tryOut(),
      declare: (device: Device, kind: Device['kind']) => {
        input.devices.declare(device, kind);
        this.frame.goTo(PAGES[kind]); // that is where it is found from now on
      },
    });
    const keys = new Bindings(controls, 'key', () => ['keys'], dialsOn('keyboard'));
    this.pad = new GamepadPage(input, on('pad'));
    this.wheel = new WheelPage(input, on('wheel'), () => this.afresh(),
      () => this.say(['Your wheel is ready. Give its other buttons something to do in the list.']));
    this.pages = { keys: { kind: 'keys', bindings: keys, list: new BindingList(keys, 2, 'key', on('keys')) }, pad: this.pad, wheel: this.wheel };
    this.view = new Bindings(controls, 'key', () => [], dialsOn('view'));
    this.seat = new SeatPicture(view, input);
    const sliders = (page: DialPage) => dialsOn(page).map((name) => dialSlider(name, controls));
    this.frame = new TabbedPanel('controls', 'Controls', [
      { name: PAGES.keys, content: [el('div', { class: 'dials-row' }, ...sliders('keyboard')), this.pages.keys.list.node] },
      { name: PAGES.pad, content: this.pad.content },
      { name: PAGES.wheel, rest: ' and pedals', content: this.wheel.content },
      { name: PAGES.view, content: [
        el('div', { class: 'device' }, ...sliders('view')),
        el('figure', {}, this.seat.node, el('figcaption', {}, 'Look around in the picture: drag it, or use the stick or the keys for looking.')),
      ] },
    ], el('button', { class: 'button outline', type: 'button', onclick: () => actions.close() }, 'Close', wayBack('pause')),
    el('div', { class: 'line' }, this.line, this.clear, this.undo, this.reset));
    this.frame.turned = () => this.turned();
    const { root } = this.frame;
    root.addEventListener('keydown', (e) => this.arrows(e), { capture: true }); // before the tabs take them
    // whoever clicks on something else does not want a new key after all
    root.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('.line, .ear')) this.forget(); }, { capture: true });
    controls.events.on('change', () => this.refresh());
    prompts.on('change', () => this.refresh());
    input.devices.events.on('change', () => this.refresh());
    this.refresh();
    this.idle();
  }

  get root(): HTMLElement {
    return this.frame.root;
  }

  /** It waits for a key or a button, or for a button to be let go, or the player tries them all. Nothing else may react to them. */
  get listening(): boolean {
    return !!this.question || !!this.settling || this.trying !== null;
  }

  /** It opens at the page about what the player has in hand, or once about something new that has to be set up. */
  open(): void {
    const { list } = this.input.devices;
    const fresh = list.find((d) => !d.ready && !this.seen.has(d.id));
    for (const { id } of list) this.seen.add(id);
    this.frame.open(PAGES[fresh?.kind ?? inHand()]);
    this.turned();
  }

  close(): void {
    this.forget();
    this.settling = null;
    if (this.wheel.assistant.isOpen) this.wheel.showAssistant(false);
    this.frame.close();
    this.showSeat(false);
  }

  turn(way: 1 | -1): void {
    this.frame.turn(way);
  }

  /** One step back inside the panel. False if there is none, and the panel can be closed. */
  back(): boolean {
    if (this.question || this.trying !== null) this.forget();
    else if (this.wheel.assistant.isOpen && this.page === 'wheel') this.wheel.showAssistant(false);
    else return false;
    return true;
  }

  private get page(): PageId {
    return (Object.keys(PAGES) as PageId[]).find((id) => PAGES[id] === this.frame.page)!;
  }

  private get bindings(): Bindings {
    const { page } = this;
    return page === 'view' ? this.view : this.pages[page].bindings;
  }

  private turned(): void {
    this.forget();
    this.afresh();
    this.showSeat(!this.root.hidden && this.page === 'view');
  }

  /** The page shows something else. */
  private afresh(): void {
    this.idle();
    this.refresh();
  }

  private showSeat(on: boolean): void {
    if (on !== this.showsSeat) this.actions.seat((this.showsSeat = on));
  }

  /** Everything on the pages as it is set now. */
  private refresh(): void {
    for (const { list } of Object.values(this.pages)) list.show();
    this.reset.disabled = !this.bindings.changed;
    this.reset.hidden = this.page === 'wheel' && this.wheel.assistant.isOpen;
  }

  // ---- asking for a new key

  private ask(spot: Spot): void {
    this.forget();
    const { page: { kind, bindings, list }, action, slot } = spot;
    const name = ACTION_NAMES[action];
    const has = bindings.placesOf(action)[slot];
    if (kind !== 'keys' && !(kind === 'pad' ? this.pad : this.wheel).present) return this.say(['Plug it in first, then press any button on it.']);
    if (kind === 'keys' && has?.code === MENU_KEY) return this.take(spot);
    const question: Question = { ...spot, left: PATIENCE, heard: null, stop: () => {} };
    if (kind !== 'keys') question.stop = this.input.devices.listen(kind, (device, part) => { question.heard = { board: device.board, code: part }; });
    this.question = question;
    const keep = has ? [' keeps ', { ...has, action }] : [' leaves it as it is'];
    if (kind === 'keys') this.write([`Press the new key for ${name}. `, { board: 'keys', code: MENU_KEY, action }, ...keep, '.'], 'ask');
    else {
      const what = (kind === 'wheel' && TURN_OR_PRESS[action]) || `Press the new button for ${name}${kind === 'pad' ? ', or move a stick' : ''}. `;
      this.write([what, 'Wait ', el('span', { class: 'figure', 'aria-live': 'off' }, String(PATIENCE)), ' seconds to leave it as it is.'], 'ask');
    }
    list.wait({ action, slot, says: kind === 'keys' ? 'Press a key' : 'Press a button', label: this.line.textContent! });
    this.clear.replaceChildren(...(has ? ['Take ', cap(has, action, true), ' away'] : []));
    this.clear.hidden = !has;
    this.refresh();
  }

  private tryOut(): void {
    this.forget();
    this.trying = TRIED;
    this.write([`Press and move anything: the menu will not react. Let go for ${TRIED} seconds to get back to it.`], 'ask');
  }

  /** No new key after all, or enough of trying. */
  private forget(): void {
    if (!this.question && this.trying === null) return;
    this.trying = null;
    this.answer();
    this.idle();
    this.refresh();
  }

  /** The question is over, one way or another. */
  private answer(): void {
    this.question?.stop();
    this.question?.page.list.wait(null);
    this.question = null;
    this.clear.hidden = true;
  }

  /** The new key or button for what was asked. */
  private give(place: Place): void {
    const { page, action, slot } = (this.changed = this.question!);
    this.answer();
    this.say(page.bindings.give(action, slot, place));
  }

  private take(spot: Spot): void {
    this.changed = spot;
    this.say(spot.page.bindings.take(spot.action, spot.slot));
  }

  private clearAsked(): void {
    const { page, action, slot } = this.question!;
    this.answer();
    this.take({ page, action, slot });
    page.list.focus(action, slot);
  }

  /** A key went down anywhere on the page. Returns whether it was meant for this panel alone. */
  takes(e: KeyboardEvent): boolean {
    const { question } = this;
    if (!question && this.trying === null) return false;
    if (e.code === MENU_KEY) {
      if (!e.repeat) this.forget();
      return true;
    }
    if (question?.page.kind !== 'keys') return false;
    if (e.repeat) return true;
    const why = whyNotKey(e);
    if (why) this.write([`${why} Press another key for ${ACTION_NAMES[question.action]}.`], 'ask');
    else this.give({ board: 'keys', code: e.code });
    return true;
  }

  /** Once per frame while the panel is open, after the devices have been read. */
  update(dt: number): void {
    const { question, settling } = this;
    if (settling && this.input.devices.read(settling.board, settling.code) <= RELEASED) this.settling = null;
    if (question?.heard) this.hear(question, question.heard);
    else if (question && question.page.kind !== 'keys') {
      const before = Math.ceil(question.left);
      question.left -= dt;
      const now = Math.ceil(question.left);
      if (now <= 0) this.forget();
      else if (now !== before) this.line.querySelector('.figure')!.textContent = String(now);
    }
    const page = this.page === 'pad' ? this.pad : this.page === 'wheel' ? this.wheel : null;
    page?.update(dt);
    if (this.showsSeat) this.seat.update();
    if (this.trying === null) return;
    this.trying = page?.busy ? TRIED : this.trying - dt;
    if (this.trying <= 0) this.forget();
  }

  private hear(question: Question, place: Place): void {
    const why = whyNotPart(question.action, place.code);
    this.settling = place;
    if (!why) return this.give(place);
    const { page, action, slot } = question;
    this.ask({ page, action, slot });
    this.write([`${why} Press another button for ${ACTION_NAMES[action]}.`], 'ask');
  }

  /** Call right after the game has drawn a frame. */
  paint(): void {
    if (this.showsSeat) this.seat.paint();
  }

  // ---- the line under the tabs

  private takeBack(): void {
    const { changed } = this;
    this.say(this.bindings.undo());
    if (changed) changed.page.list.focus(changed.action, changed.slot);
    else this.reset.focus();
  }

  private resetPage(): void {
    this.forget();
    this.changed = null;
    this.say(this.bindings.resetAll());
    this.undo.focus();
  }

  /** Tells what has happened. */
  private say(said: Said): void {
    this.write(said, 'news');
    this.refresh();
  }

  /** Nothing has happened: tells what one can do here. */
  private idle(): void {
    const { page } = this;
    const nothingToChoose = page === 'view' || (page === 'wheel' && !this.wheel.present);
    const lost = this.input.controls.fleeting ? ' This browser does not keep settings: they are gone when you close the page.' : '';
    if (page === 'wheel' && this.wheel.assistant.isOpen) this.write(['One step at a time. Nothing changes until you keep it.']);
    else if (nothingToChoose) this.write([`Everything takes effect at once.${lost}`]);
    else this.write(withKeys(`Choose a ${page === 'keys' ? 'key' : 'button'} to change it. {delete} takes it away.${lost}`));
  }

  private write(parts: (Said[number] | Node)[], tone: 'ask' | 'news' | null = null): void {
    this.line.className = tone ?? '';
    this.undo.hidden = tone !== 'news' || !this.bindings.canUndo;
    this.line.replaceChildren(...parts.map((part) => (typeof part === 'string' || part instanceof Node ? part : cap(part, part.action, true))));
  }

  /** The arrow keys walk over the lists, and leave sliders and tabs alone. */
  private arrows(e: KeyboardEvent): void {
    const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[e.key];
    if (!way || !(e.target as HTMLElement).closest('.page button')) return;
    e.preventDefault();
    step(this.root, way);
  }
}
