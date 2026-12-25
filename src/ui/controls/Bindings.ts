/**
 * Gives actions other keys or buttons, takes that back again, and says in one line what has happened. There is one of these for the keyboard, one
 * for gamepads, and one for the steering wheel. Pedals can have a plug of their own, so a wheel may be several devices, and several boards.
 */
import { DEFAULT_KEYS, type Action, type DialName } from '../../config/controls';
import { MENU_KEY, type Board, type Controls } from '../../input/Controls';
import { ACTION_NAMES } from '../actionNames';
import type { Place } from '../prompts';

/** A line of text with keys and buttons in it, which are drawn. */
export type Said = (string | (Place & { action: Action }))[];

const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];

export class Bindings {
  private before: (() => void) | null = null;

  /** `word` is what a player calls the things on these boards. `dials` are the sliders and switches that belong to them. */
  constructor(
    private readonly controls: Controls, private readonly word: 'key' | 'button',
    readonly boards: () => readonly Board[], private readonly dials: readonly DialName[],
  ) {}

  /** What works this action. On the keyboard, the first of two is the one that messages name. */
  placesOf(action: Action): Place[] {
    return this.boards().flatMap((board) => this.controls.of(board)[action].map((code) => ({ board, code })));
  }

  /** What it was before the player changed anything. */
  private firstOf(action: Action): Place[] {
    return this.boards().flatMap((board) => this.controls.first(board)[action].map((code) => ({ board, code })));
  }

  isChanged(action: Action): boolean {
    return key(this.placesOf(action)) !== key(this.firstOf(action));
  }

  /** It had something to work it once, and the player has given that to something else or taken it away. */
  isBare(action: Action): boolean {
    return !this.placesOf(action).length && this.firstOf(action).length > 0;
  }

  /** Something on this page is not as it was at first. */
  get changed(): boolean {
    return this.boards().some((board) => this.controls.isChanged(board)) || this.dials.some((name) => this.controls.dial(name) !== this.controls.start(name));
  }

  /** There is something that `undo` can take back. */
  get canUndo(): boolean {
    return !!this.before;
  }

  /** Gives an action this key or button. `slot` is 0 for the first one and 1 for the second. */
  give(action: Action, slot: number, place: Place): Said {
    const name = ACTION_NAMES[action];
    const at = this.placesOf(action).findIndex((has) => key([has]) === key([place]));
    if (at === slot || (at === 0 && !this.placesOf(action)[slot])) return this.nothing(`${name} is `, { ...place, action }, ' already.');
    this.remember();
    for (const board of this.boards()) while (board !== place.board && this.controls.of(board)[action].length) this.controls.bind(board, action, 0, null);
    const robbed = this.controls.bind(place.board, action, slot, place.code);
    if (robbed.length) return [{ ...place, action: robbed[0]! }, ` was ${robbed.map((a) => ACTION_NAMES[a]).join(' and ')}. `, ...this.left(robbed)];
    return [`${name} is now `, ...this.listed(action), '.'];
  }

  /** Takes a key or button away from an action. */
  take(action: Action, slot: number): Said {
    const place = this.placesOf(action)[slot];
    if (!place) return this.nothing(...this.left([action]));
    if (place.code === MENU_KEY && place.board === 'keys') return this.nothing({ ...place, action }, ' always opens the menu, so that there is a way out.');
    this.remember();
    this.controls.bind(place.board, action, this.controls.of(place.board)[action].indexOf(place.code), null);
    return this.left([action]);
  }

  /** Gives an action back what it had at first. What has been given of it to others goes back to it. */
  reset(action: Action): Said {
    this.remember();
    const had = new Map(ACTIONS.map((a) => [a, key(this.placesOf(a))]));
    for (const board of this.boards()) this.controls.reset(board, action);
    const robbed = ACTIONS.filter((a) => a !== action && had.get(a) !== key(this.placesOf(a)));
    const now = this.placesOf(action).length ? [`${ACTION_NAMES[action]} is `, ...this.listed(action), ' again.'] : this.left([action]);
    return robbed.length ? [...now, ' ', ...this.left(robbed)] : now;
  }

  /** Everything on the page as it was at first. */
  resetAll(): Said {
    this.remember();
    for (const board of this.boards()) this.controls.reset(board);
    this.controls.resetDials(this.dials);
    return ['Everything on this page is as it was at first.'];
  }

  /** Takes the last change back. */
  undo(): Said {
    this.before?.();
    this.before = null;
    return ['Undone.'];
  }

  /** What to say when nothing has been changed, so there is nothing to take back either. */
  private nothing(...said: Said): Said {
    this.before = null;
    return said;
  }

  private remember(): void {
    const boards = this.boards().map((board) => [board, { ...this.controls.of(board) }] as const);
    const dials = this.dials.map((name) => [name, this.controls.dial(name)] as const);
    this.before = () => {
      for (const [board, all] of boards) this.controls.restore(board, all);
      for (const [name, value] of dials) if (value !== this.controls.dial(name)) this.controls.turn(name, value);
    };
  }

  /** "Shift up has no key now. Accelerate still has W." */
  private left(actions: Action[]): Said {
    if (actions.length > 1 && actions.every((a) => !this.placesOf(a).length)) return [`${actions.length > 2 ? 'They' : 'Both'} have no ${this.word} now.`];
    return actions.flatMap((action, i): Said => {
      const has = this.placesOf(action).length > 0;
      return [`${i ? ' ' : ''}${ACTION_NAMES[action]} ${has ? 'still has ' : `has no ${this.word} now`}`, ...this.listed(action), '.'];
    });
  }

  /** "W or Up arrow" */
  private listed(action: Action): Said {
    return this.placesOf(action).flatMap((place, i): Said => [...(i ? [' or '] : []), { ...place, action }]);
  }
}

const key = (places: readonly Place[]): string => places.map(({ board, code }) => `${board} ${code}`).join();
