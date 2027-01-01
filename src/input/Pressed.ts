/**
 * How far every action is pressed, on the keyboard and on whatever is plugged in. Some parts are only down or up, others know how far they are
 * moved. What was pressed in a menu belongs to the menu, and what was pressed to wake a gamepad up has only done that: both count for nothing
 * afterwards until they have been let go once. Only whoever has a foot on a pedal already when the menu closes drives off at once.
 */
import { FEEL, type Action } from '../config/controls';
import { clamp } from '../core/math';
import type { Board, Controls } from './Controls';
import type { Device, Devices } from './Devices';
import { between, lookOf } from './feel';
import { isHalf } from './parts';

/** A trigger, stick or pedal counts as a pressed button from here on, and as let go again below the second number. */
export const PRESSED = 0.5;
export const RELEASED = 0.35;
const PEDALS: readonly Action[] = ['throttle', 'brake'];
/** Pressed no further than this, something has been let go for good. */
export const UP = 0.1;

export class Pressed {
  /** Keys that are down. */
  readonly held = new Set<string>();
  /** The window is not in front, so nobody drives. */
  away = false;
  /** Keys, and parts of a device as "board part", that count for nothing until they have been let go. */
  private readonly spent = new Set<string>();
  /** Parts of a device that were down on the road already. */
  private readonly before = new Set<string>();

  /** `taken` are parts of a device that do something else here: they count for nothing. */
  constructor(
    private readonly controls: Controls, private readonly devices: Devices, private readonly taken: (board: Board, part: string) => boolean = () => false,
  ) {
    devices.events.on('lost', ({ board }) => {
      if (this.boards().some((d) => d.board === board)) return;
      for (const parts of [this.spent, this.before]) for (const name of parts) if (name.startsWith(`${board} `)) parts.delete(name);
    });
  }

  /** Each board that is plugged in, once. */
  boards(kind?: Device['kind']): readonly Device[] {
    return kind ? this.devices.boards.filter((d) => d.kind === kind) : this.devices.boards;
  }

  /** It has done something else together with another part, and counts for nothing until it has been let go. */
  spend(board: Board, part: string): void {
    this.spent.add(`${board} ${part}`);
  }

  press(code: string, menu: boolean): void {
    this.held.add(code);
    if (menu) this.spent.add(code);
    else this.spent.delete(code); // it may have been let go in another window
  }

  release(code: string): void {
    this.held.delete(code);
    this.spent.delete(code);
  }

  /** On the keyboard: 1 or 0. */
  key(a: Action): number {
    return this.controls.of('keys')[a].some((c) => this.held.has(c) && !this.spent.has(c)) ? 1 : 0;
  }

  /** On whatever is only down or up: a key, or a button of a device. */
  plain(a: Action): number {
    if (this.key(a)) return 1;
    return this.boards().some(({ board }) => this.controls.of(board)[a].some((part) => this.devices.isPlain(board, part) && this.part(board, part) > PRESSED)) ? 1 : 0;
  }

  /** On whatever knows how far it is moved on one board: a stick, a trigger, a pedal, a steering wheel. `feel` can take off a dead zone. */
  graded(board: Board, a: Action, feel = (way: number, _part: string): number => way): number {
    let most = 0;
    for (const part of this.controls.of(board)[a]) if (!this.devices.isPlain(board, part)) most = Math.max(most, feel(this.part(board, part), part));
    return most;
  }

  /** On anything. A stick only counts from its dead zone on. */
  amount(a: Action): number {
    let most = this.key(a);
    for (const { board, kind } of this.devices.boards) {
      for (const part of this.controls.of(board)[a]) {
        const way = this.part(board, part);
        most = Math.max(most, kind === 'pad' && isHalf(part) ? this.beyond(way) : way);
      }
    }
    return most;
  }

  /** Where the player looks with sticks, buttons and keys, -1 to 1: to the right, and up. */
  looks(): [x: number, y: number] {
    let x = this.plain('lookRight') - this.plain('lookLeft');
    let y = this.plain('lookUp') - this.plain('lookDown');
    const reversed = this.controls.dial('invertLook') === 1;
    for (const { board } of this.boards()) {
      const [dx, dy] = lookOf(this.graded(board, 'lookRight') - this.graded(board, 'lookLeft'), this.graded(board, 'lookUp') - this.graded(board, 'lookDown'));
      x += dx;
      y += reversed ? -dy : dy; // only a stick can be pulled back; a key for looking up always looks up
    }
    return [clamp(x, -1, 1), clamp(y, -1, 1)];
  }

  /** How far a stick is out of its dead zone, 0 to 1. */
  beyond(way: number): number {
    return between(way, this.controls.dial('stickDeadZone'), FEEL.stick.end);
  }

  private part(board: Board, part: string): number {
    return this.away || this.spent.has(`${board} ${part}`) || this.taken(board, part) ? 0 : this.devices.read(board, part);
  }

  /**
   * Once per frame: keeps track of what is pressed in a menu, and of what is down on the devices that have just been found, `fresh`. Steering wheels and
   * pedals are left out: nobody works a menu with them, and they are where they are. The stick and the triggers that drive with a gamepad wake it up like
   * any button, but then they only have to be moved: see InHand.ts.
   */
  watch(menu: boolean, fresh: readonly Device[]): void {
    for (const { board, kind } of this.boards()) {
      const woken = fresh.some((d) => d.board === board);
      for (const part of this.devices.parts(board)) {
        const drives = this.drives(board, part);
        if (kind === 'wheel' && drives) continue;
        const name = `${board} ${part}`;
        const way = this.devices.read(board, part);
        if ((isHalf(part) ? this.beyond(way) : way) <= UP) {
          this.spent.delete(name);
          this.before.delete(name);
        } else if (!this.before.has(name) && (menu ? !this.drives(board, part, PEDALS) : woken && !drives)) this.spent.add(name);
        else if (!menu) this.before.add(name);
      }
    }
  }

  /** It steers or is a pedal, and knows how far it is moved. */
  private drives(board: Board, part: string, as: readonly Action[] = [...PEDALS, 'left', 'right']): boolean {
    return !this.devices.isPlain(board, part) && as.some((a) => this.controls.of(board)[a].includes(part));
  }
}
