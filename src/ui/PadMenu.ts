/**
 * The menus with a gamepad, or with the buttons of a steering wheel. The direction pad and the left stick walk over the page, A presses, B goes back,
 * the bumpers or paddles turn the pages, X takes a key away on the controls screen, and the right stick scrolls. The buttons for the menu, the map
 * and help do the same here as on the road, and Game answers to them.
 */
import type { Device, Devices } from '../input/Devices';
import { RELEASED } from '../input/Pressed';
import { commandOf, type Command } from './menuButtons';
import type { Way } from './nearest';
import { enter, focused, isSlider, scroller, step } from './walk';

/** Held down, the direction pad goes on by itself after `first` seconds, then every `next` seconds. Sliders go faster after `long` seconds. */
const REPEAT = { first: 0.5, next: 0.1, long: 1.5, notches: 5 };
/** The right stick scrolls so many windows a second when it is all the way there, and nothing in its dead zone. */
const SCROLL = 1.6;
const REST = 0.2;

export interface MenuHost {
  /** The menu or panel that lies on top, or null on the road. */
  readonly top: HTMLElement | null;
  /** A new button is being asked for. The menu must not react to any. */
  readonly listening: boolean;
  /** The right stick looks around in a picture there, and does not scroll it away. */
  readonly looking: boolean;
  /** What is pressed there is no command: a steering wheel is being set up. */
  ignores(device: Device, part: string): boolean;
  /** The player works the menu with this. */
  use(device: Device): void;
  back(): void;
  /** To the next or the previous page of a panel. */
  turn(way: 1 | -1): void;
}

export class PadMenu {
  /** Pressed since the last frame, while a menu was open. */
  private pressed: { device: Device; part: string; command: Command }[] = [];
  private held: { device: Device; part: string; way: Way; seconds: number; next: number } | null = null;
  /** Just plugged in, or just noticed by the browser. The button that did that is no command. */
  private readonly fresh = new Set<number>();

  constructor(private readonly host: MenuHost, private readonly page: HTMLElement, private readonly devices: Devices) {
    devices.events.on('found', ({ index }) => this.fresh.add(index));
    devices.events.on('down', ({ device, part }) => {
      if (!host.top || host.listening || this.fresh.has(device.index) || host.ignores(device, part)) return;
      const command = commandOf(devices, device, part);
      if (command) this.pressed.push({ device, part, command });
    });
    // the ring around whatever has the focus follows the gamepad, until somebody takes the keys or the mouse
    for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, (e) => { if (e.isTrusted) page.classList.remove('by-pad'); }, { capture: true });
  }

  /** Once per frame, after the devices have been read and the game has answered to what was pressed. */
  update(dt: number): void {
    const { pressed } = this;
    this.pressed = [];
    this.fresh.clear();
    if (!this.host.top || this.host.listening) {
      this.held = null;
      return;
    }
    for (const { device, part, command } of pressed) {
      if (this.host.top && !this.host.listening) this.obey(device, part, command);
    }
    this.repeat(dt);
    this.scroll(dt);
  }

  private obey(device: Device, part: string, command: Command): void {
    const { host, page } = this;
    const top = host.top!;
    host.use(device);
    page.classList.add('by-pad');
    if (command === 'back') host.back();
    else if (command === 'next') host.turn(1);
    else if (command === 'previous') host.turn(-1);
    else if (command === 'press') this.press(top);
    else if (command === 'clear') focused(top)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    else if (this.isMeant(device, part)) {
      step(top, command);
      this.held = { device, part, way: command, seconds: 0, next: REPEAT.first };
    }
  }

  /** Of a stick that is held at a slant the larger way counts. */
  private isMeant({ board }: Device, part: string): boolean {
    if (part[0] !== 'a') return true;
    const other = part[1] === '0' ? 'a1' : 'a0';
    return this.devices.read(board, part) >= Math.max(this.devices.read(board, `${other}-`), this.devices.read(board, `${other}+`));
  }

  private press(top: HTMLElement): void {
    const now = focused(top);
    if (!now) return enter(top);
    // Enter drives off from a place that is chosen already, and from a place on the map
    const chosen = now instanceof HTMLInputElement && (now.type === 'range' || (now.type === 'radio' && now.checked));
    if (chosen) now.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    else now.click();
  }

  private repeat(dt: number): void {
    const { held, host } = this;
    if (!held) return;
    if (this.devices.read(held.device.board, held.part) <= RELEASED) {
      this.held = null;
      return;
    }
    held.seconds += dt;
    if (held.seconds < held.next) return;
    held.next = held.seconds + REPEAT.next;
    step(host.top!, held.way, { far: held.seconds > REPEAT.long && isSlider(focused(host.top!)) ? REPEAT.notches : 1 });
  }

  private scroll(dt: number): void {
    const { host: { top, looking }, devices } = this;
    if (!top || looking) return;
    const way = devices.read('pad', 'a3+') - devices.read('pad', 'a3-'); // on anything else this axis may be a throttle that lies at its end
    if (Math.abs(way) > REST) scroller(focused(top), top)?.scrollBy({ top: Math.sign(way) * way * way * SCROLL * innerHeight * dt });
  }
}
