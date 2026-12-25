/**
 * How far every action is pressed, on the keyboard and on whatever is plugged in. Some parts are only down or up, others know how far they are
 * moved. What was pressed in a menu belongs to the menu, and counts for nothing afterwards until it has been let go once.
 */
import { FEEL, type Action } from '../config/controls';
import { clamp } from '../core/math';
import type { Board, Controls } from './Controls';
import type { Device, Devices } from './Devices';
import { between, lookOf } from './feel';
import { isHalf, isWhole } from './parts';

/** A trigger, stick or pedal counts as a pressed button from here on, and as let go again below the second number. */
export const PRESSED = 0.5;
export const RELEASED = 0.35;
/** Pressed no further than this, something that was pressed in a menu has been let go. */
const UP = 0.1;

export class Pressed {
  /** Keys that are down. */
  readonly held = new Set<string>();
  /** The window is not in front, so nobody drives. */
  away = false;
  /** Keys, and parts of a device as "board part", that were pressed in a menu and have not been let go since. */
  private readonly spent = new Set<string>();
  /** Parts of a device that were down already when the menu opened. */
  private readonly before = new Set<string>();

  constructor(private readonly controls: Controls, private readonly devices: Devices) {}

  /** Each board that is plugged in, once. */
  boards(kind?: Device['kind']): readonly Device[] {
    return kind ? this.devices.boards.filter((d) => d.kind === kind) : this.devices.boards;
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

  /** On whatever knows how far it is moved on one board: a stick, a trigger, a pedal, a steering wheel. Without any dead zone. */
  graded(board: Board, a: Action): number {
    let most = 0;
    for (const part of this.controls.of(board)[a]) if (!this.devices.isPlain(board, part)) most = Math.max(most, this.part(board, part));
    return most;
  }

  /** On anything. A stick only counts from its dead zone on. */
  amount(a: Action): number {
    let most = this.key(a);
    for (const { board } of this.devices.boards) {
      for (const part of this.controls.of(board)[a]) {
        const way = this.part(board, part);
        most = Math.max(most, board === 'pad' && isHalf(part) ? this.beyond(way) : way);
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
    return this.away || this.spent.has(`${board} ${part}`) ? 0 : this.devices.read(board, part);
  }

  /** Once per frame: keeps track of what is pressed in a menu. Steering wheels and pedals are left out, because nobody works a menu with them. */
  watch(menu: boolean): void {
    for (const { board, kind } of this.boards()) {
      for (const part of this.devices.parts(board)) {
        if (isWhole(part) || (kind === 'wheel' && isHalf(part))) continue;
        const name = `${board} ${part}`;
        const way = this.devices.read(board, part);
        if ((isHalf(part) ? this.beyond(way) : way) <= UP) {
          this.spent.delete(name);
          this.before.delete(name);
        } else if (!menu) this.before.add(name);
        else if (!this.before.has(name)) this.spent.add(name);
      }
    }
  }
}
