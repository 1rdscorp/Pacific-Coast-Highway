/**
 * Keys and buttons in the text on the screen. Messages from anywhere in the game name an action in curly brackets, such as "Press {reset} to get
 * back on the road". Here its key takes that place, or its button on the gamepad or the wheel that the player has in hand. When the player takes
 * up something else, or gives the action another key, it changes everywhere on the page.
 */
import type { Action, DialName } from '../config/controls';
import { Emitter } from '../core/events';
import { Controls, type Board } from '../input/Controls';
import type { Device } from '../input/Devices';
import type { Input, Using } from '../input/Input';
import { ACTION_NAMES } from './actionNames';
import { drawing, el } from './dom';
import { keyNames, learnKeys } from './keyNames';
import { partFor, type Command } from './menuButtons';
import { otherPart, padPart, printsOn, type PartName } from './partNames';

/** One key or part, and the board that it is on. */
export interface Place { board: Board; code: string }

/** What works the menus on the keyboard. On gamepads and wheels see menuButtons.ts. */
const MENU_KEYS = { enter: { key: 'Enter', command: 'press' }, delete: { key: 'Delete', command: 'clear' } } as const;
type MenuKey = keyof typeof MENU_KEYS;

/** Without a page there are only the keys that everybody begins with. */
let controls = new Controls(null);
let input: Input | null = null;
/** The gamepad that was used last: its place in the browser's list. */
let lastPad = -1;

/** `change`: some key or button on the page has to be drawn anew. */
export const prompts = new Emitter<{ change: null }>();

/** From now on the page shows the keys that are set here, and follows what the player has in hand. */
export function followInput(playing: Input): void {
  input = playing;
  ({ controls } = playing);
  controls.events.on('change', (board) => { if (board !== null) refresh(); });
  playing.events.on('using', refresh);
  playing.devices.events.on('change', refresh);
  playing.devices.events.on('down', ({ device }) => {
    if (device.kind !== 'pad' || device.index === lastPad) return;
    lastPad = device.index;
    refresh(); // another one may have other letters on it
  });
  learnKeys(refresh);
  refresh();
}

/** What the player has in hand, and is still plugged in. */
export const inHand = (): Using => (devicesInHand().length ? input!.using : 'keys');
const devicesInHand = (): readonly Device[] => (input ? input.devices.list.filter((d) => d.kind === input!.using) : []);

/** How a slider or switch of the controls screen is set. */
export const dialNow = (name: DialName): number => controls.dial(name);

/** What works this action: on what the player has in hand, or else on the keyboard. Nothing if it has no key either. */
export function placesOf(action: Action, orKeys = true): Place[] {
  const boards = new Set(devicesInHand().map((d) => d.board));
  if (orKeys || !boards.size) boards.add('keys');
  for (const board of boards) {
    const codes = controls.of(board)[action];
    if (codes.length) return codes.map((code) => ({ board, code }));
  }
  return [];
}

/** What does this in the menus on the gamepad or wheel in hand, or null if the player has the keyboard in hand. */
function menuPlace(command: Command): Place | null {
  const [device] = devicesInHand();
  const code = device && partFor(input!.devices, device, command);
  return code ? { board: device.board, code } : null;
}

/** The keys that an action has, whatever the player has in hand. */
export const codesOf = (action: Action): readonly string[] => controls.of('keys')[action];

/** What is printed on the gamepad that was used last. */
export function padPrints(): ReturnType<typeof printsOn> {
  const pads = input?.devices.list.filter((d) => d.kind === 'pad') ?? [];
  const pad = pads.find((d) => d.index === lastPad) ?? pads[0];
  return printsOn((pad && (input!.devices.raw(pad) as Partial<Gamepad> | null)?.id) ?? '');
}

/** The name of a button or another part. What it is for helps to name the pedals. */
function partOf({ board, code }: Place, action?: Action): PartName {
  return board === 'pad' ? padPart(code, padPrints()) : otherPart(code, input?.devices.partName(board, code) ?? null, action);
}

/** In words, for labels that are only read aloud. */
export const placeName = (place: Place, action?: Action): string => (place.board === 'keys' ? keyNames.of(place.code, true) : partOf(place, action).says);

const OTHER_SHIFT: Record<string, string> = { ShiftLeft: 'ShiftRight', ShiftRight: 'ShiftLeft' };
/** One of the two Shift keys does this, and the other does not. */
const onlyOne = ({ board, code }: Place, action?: Action): boolean => !!action && code in OTHER_SHIFT && !controls.of(board)[action].includes(OTHER_SHIFT[code]!);

/** A drawing of a key, or of a button. With `exact`, the left Shift key is told apart from the right one. */
export function cap(place: Place, action?: Action, exact = onlyOne(place, action)): HTMLElement {
  return place.board === 'keys' ? keycap(place.code, exact) : partCap(partOf(place, action));
}

/** Arrow keys are drawn, because the road-sign font has no sideways arrows. */
function keycap(code: string, exact: boolean): HTMLElement {
  const name = keyNames.of(code, exact);
  const way = /^Arrow(Up|Right|Down|Left)$/.exec(code)?.[1];
  return way ? el('kbd', {}, el('span', { class: 'visually-hidden' }, name), el('i', { class: way.toLowerCase() })) : el('kbd', {}, name);
}

export function partCap({ says, print, icon, look }: PartName): HTMLElement {
  return el('kbd', { class: look || null }, el('span', { class: 'visually-hidden' }, says),
    icon ? drawing(`<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`) : el('span', { 'aria-hidden': 'true' }, print!));
}

/** The key or button for an action, for buttons on the page. If there is none on what the player has in hand, there is nothing to see. */
export const shortcut = (action: Action): HTMLElement => follow(action, 'shortcut');
/** The same for whatever closes a panel. On a gamepad that is the button that goes back in every menu. */
export const wayBack = (action: Action): HTMLElement => follow(action, 'back');

/** In a sentence, an action without any key is called by its name, so that the sentence still says something. */
type Kind = 'shortcut' | 'back' | 'mention';

function follow(what: Action | MenuKey, kind: Kind): HTMLElement {
  const node = el('span', { class: 'does', 'data-does': what, 'data-kind': kind });
  fill(node);
  return node;
}

function fill(node: HTMLElement): void {
  const { does, kind } = node.dataset as { does: Action | MenuKey; kind: Kind };
  node.replaceChildren(...capsFor(does, kind));
}

function capsFor(what: Action | MenuKey, kind: Kind): HTMLElement[] {
  if (what in MENU_KEYS) {
    const { key, command } = MENU_KEYS[what as MenuKey];
    return [cap(menuPlace(command) ?? { board: 'keys', code: key })];
  }
  const action = what as Action;
  const place = (kind === 'back' && menuPlace('back')) || placesOf(action, kind === 'mention')[0];
  if (place) return [cap(place, action)];
  return kind === 'mention' ? [el('kbd', { class: 'none' }, `${ACTION_NAMES[action]} (no key)`)] : [];
}

function refresh(): void {
  document.querySelectorAll<HTMLElement>('[data-does]').forEach(fill);
  prompts.emit('change', null);
}

/** Text with keys or buttons in the place of {actions}. {enter} is what presses a button in the menus, {delete} what takes a key away. */
export const withKeys = (text: string): (Node | string)[] =>
  text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? follow(part as Action | MenuKey, 'mention') : part)).filter((part) => part !== '');

/** A line that may name {actions} and changes often. The page is only touched when it says something else. */
export class LiveLine {
  readonly node = el('span');
  private shown = '';

  text(text: string): void {
    if (text !== this.shown) this.node.replaceChildren(...withKeys((this.shown = text)));
  }
}
