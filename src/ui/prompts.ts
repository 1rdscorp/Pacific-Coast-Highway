/**
 * Keys and buttons in the text on the screen. Messages from anywhere in the game name an action in curly brackets, such as "Press {reset} to get
 * back on the road". Here its key takes that place, or its button on the gamepad or the wheel that the player has in hand. When the player takes
 * up something else, or gives the action another key, it changes everywhere on the page.
 */
import type { Action, DialName } from '../config/controls';
import { Emitter } from '../core/events';
import { Controls, MENU_KEY, type Board } from '../input/Controls';
import { partsOf } from '../input/parts';
import type { Device } from '../input/Devices';
import type { Input, Using } from '../input/Input';
import { ACTION_NAMES } from './actionNames';
import { drawing, el } from './dom';
import { keyNames, learnKeys } from './keyNames';
import { commandOf, partFor, type Command } from './menuButtons';
import { otherPart, padPart, printsOn, roundStick, strangePart, type PartName } from './partNames';

/** One key or part, and the board that it is on. */
export interface Place { board: Board; code: string }

/** What works the menus on the keyboard. On gamepads and wheels see menuButtons.ts. */
const MENU_KEYS = { enter: { key: 'Enter', command: 'press' }, delete: { key: 'Delete', command: 'clear' }, back: { key: MENU_KEY, command: 'back' } } as const;
type MenuKey = keyof typeof MENU_KEYS;
/** Four actions that are mostly done with one thing: a stick. */
const LOOKS: readonly Action[] = ['lookLeft', 'lookRight', 'lookUp', 'lookDown'];
/** What a text can name in curly brackets. */
type Named = Action | MenuKey | 'look';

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
  let reverses = dialNow('brakeReverses'); // of all sliders and switches this one matters: the lists say how one backs up
  controls.events.on('change', (board) => {
    const before = reverses;
    reverses = dialNow('brakeReverses');
    if (board !== null || reverses !== before) refresh();
  });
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
/** The gamepad that was used last comes first: another one may be a flight stick that only lies there. */
const devicesInHand = (): readonly Device[] =>
  (input?.devices.list.filter((d) => d.kind === input!.using) ?? []).sort((a, b) => Number(b.index === lastPad) - Number(a.index === lastPad));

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

/** What gets the player back from the air to the vehicle. The keys for the views do so as well, and gamepads have a button for the next view. */
export function landing(): Action {
  const ways: Action[] = ['fly', 'camera', 'viewSeat', 'viewHood', 'viewChase', 'viewOrbit'];
  return ways.find((a) => placesOf(a, false).length) ?? ways.find((a) => placesOf(a).length) ?? 'fly';
}

/** How to look around and get closer in the view from all around: with the mouse, or with what the player has in hand if there is something for it. */
export const lookingAround = (): string => (inHand() !== 'keys' && placesOf('lookLeft', false).length
  ? 'Look around with {look}. {zoomIn} goes closer, {zoomOut} farther away.' : 'Drag to look around. Scroll to go closer or farther away.');

/** What to do about something that the player tries to drive with, although it has not been set up yet. */
export function notSetUp(device: Device): string {
  const { devices } = input!;
  const what = device.kind === 'pad' ? 'This gamepad is' : devices.steers(device) ? 'This wheel is' : 'These pedals are';
  const menu = devices.gamepad(device)?.buttons.length ? 'Press any button on it for the menu' : 'Press {pause}';
  return `${what} not set up yet. ${menu}, then choose Change controls.`;
}

/** The part of a gamepad or wheel does something in the menus. */
export function worksMenu({ board, code }: Place): boolean {
  const device = input?.devices.boards.find((d) => d.board === board);
  return !!device && commandOf(input!.devices, device, code) !== null;
}

/** How to look around in a picture in a menu. There a direction pad walks over the page instead. */
export function lookingInMenu(): string {
  const places = LOOKS.flatMap((a) => placesOf(a, false));
  return `Look around in the picture: drag it${places.length && !places.some(worksMenu) ? ', or use {look}' : ''}.`;
}

/** What does this in the menus on the gamepad or wheel in hand, or null if the player has the keyboard in hand. */
function menuPlace(command: Command): Place | null {
  const device = devicesInHand().find((d) => input!.devices.gamepad(d)?.buttons.length); // pedals with a plug of their own have none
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
  if (board === 'pad') return padPart(code, padPrints());
  const name = input?.devices.partName(board, code) ?? null;
  return isGamepad(board) ? strangePart(code, name) : otherPart(code, name, action);
}

/** Also one that the browser does not know. */
export const isGamepad = (board: Board): boolean => board === 'pad' || !!input?.devices.isPad(board);

/** In words, for labels that are only read aloud. */
export const placeName = (place: Place, action?: Action, exact = true): string => (place.board === 'keys' ? keyNames.aloud(place.code, exact)
  : partsOf(place.code).map((code) => partOf({ ...place, code }, action).says).join(' and '));

const OTHER_SHIFT: Record<string, string> = { ShiftLeft: 'ShiftRight', ShiftRight: 'ShiftLeft' };
/** One of the two Shift keys does this, and the other does not. */
export const onlyOne = ({ board, code }: Place, action?: Action): boolean => !!action && code in OTHER_SHIFT && !controls.of(board)[action].includes(OTHER_SHIFT[code]!);

/** A drawing of a key, or of a button. With `exact`, the left Shift key is told apart from the right one. */
export function cap(place: Place, action?: Action, exact = onlyOne(place, action)): HTMLElement {
  if (place.board === 'keys') return keycap(place.code, exact);
  const caps = partsOf(place.code).map((code) => partCap(partOf({ ...place, code }, action)));
  return caps.length < 2 ? caps[0]! : el('span', { class: 'pair' }, caps[0]!, caps[1]!);
}

/** Arrow keys are drawn, because the road-sign font has no sideways arrows. Screen readers get words for those and for all other signs. */
function keycap(code: string, exact: boolean): HTMLElement {
  const [name, says] = [keyNames.of(code, exact), keyNames.aloud(code, exact)];
  const way = /^Arrow(Up|Right|Down|Left)$/.exec(code)?.[1];
  if (!way && says === name) return el('kbd', {}, name);
  return el('kbd', {}, el('span', { class: 'visually-hidden' }, says), way ? el('i', { class: way.toLowerCase() }) : el('span', { 'aria-hidden': 'true' }, name));
}

/** In the place of a key that an action has not got. Without `says` it is an empty box. */
export const noKey = (says: string): HTMLElement => el('kbd', { class: 'none' }, says || el('span', { class: 'visually-hidden' }, 'no key'));

export function partCap({ says, print, icon, look }: PartName): HTMLElement {
  return el('kbd', { class: look || null }, el('span', { class: 'visually-hidden' }, says),
    icon ? drawing(`<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`) : el('span', { 'aria-hidden': 'true' }, print!));
}

/** The button for an action, for buttons on the page, or its key if there is none on what the player has in hand. */
export const shortcut = (action: Action): HTMLElement => follow(action, 'shortcut');
/** Of two that are pressed together only the second one, for whoever holds the first already. */
export const second = (action: Action): HTMLElement => follow(action, 'second');
/** The same for whatever closes a panel. On a gamepad that is the button that goes back in every menu. */
export const wayBack = (action: Action): HTMLElement => follow(action, 'back');

/**
 * In a sentence, or at its `beginning`, an action without any key is called by its name, so that the sentence still says something. Elsewhere there is nothing to
 * see. And while the player has a gamepad or a wheel in hand, a sentence says of a key that it is one: B and X are on both.
 */
type Kind = 'shortcut' | 'second' | 'back' | 'mention' | 'beginning';

function follow(what: Named, kind: Kind): HTMLElement {
  const node = el('span', { class: 'does', 'data-does': what, 'data-kind': kind });
  fill(node);
  return node;
}

function fill(node: HTMLElement): void {
  const { does, kind } = node.dataset as { does: Named; kind: Kind };
  node.replaceChildren(...capsFor(does, kind));
}

/** What the player has in hand for looking around, or else the keys for it. A stick is one thing, though it does all four. */
function lookCaps(): (HTMLElement | string)[] {
  const own = LOOKS.map((a) => placesOf(a, false)[0]);
  const places = own.some(Boolean) ? own : LOOKS.map((a) => placesOf(a)[0]);
  const axis = ['a0-', 'a2-'].indexOf(places[0]?.code ?? '') * 2;
  const isStick = places.every((p) => p?.board === 'pad') && places.map((p) => p!.code).join() === `a${axis}-,a${axis}+,a${axis + 1}-,a${axis + 1}+`;
  return isStick ? [partCap(roundStick(axis))] : places.flatMap((place, i) => (place ? [cap(place, LOOKS[i]), ' '] : [])).slice(0, -1);
}

function capsFor(what: Named, kind: Kind): (HTMLElement | string)[] {
  if (what === 'look') return lookCaps();
  if (what in MENU_KEYS) {
    const { key, command } = MENU_KEYS[what as MenuKey];
    return [cap(menuPlace(command) ?? { board: 'keys', code: key })];
  }
  const action = what as Action;
  const place = (kind === 'back' && menuPlace('back')) || placesOf(action)[0];
  const told = kind === 'mention' || kind === 'beginning';
  if (!place) return told ? [noKey(`${ACTION_NAMES[action]} (no key)`)] : [];
  if (kind === 'second') return [cap({ ...place, code: partsOf(place.code).at(-1)! }, action)];
  const apart = told && place.board === 'keys' && inHand() !== 'keys';
  return [...(apart ? [kind === 'beginning' ? 'Key\u00a0' : 'key\u00a0'] : []), cap(place, action)];
}

function refresh(): void {
  document.querySelectorAll<HTMLElement>('[data-does]').forEach(fill);
  prompts.emit('change', null);
}

/**
 * Text with keys or buttons in the place of {actions}. {enter} is what presses a button in the menus, {delete} what takes a key away, {back} what goes
 * back, and {look} what looks around.
 */
export const withKeys = (text: string): (Node | string)[] =>
  text.split(/\{(\w+)\}/).map((part, i, all) => (i % 2 ? follow(part as Named, BEGINS.test(all[i - 1]!) ? 'beginning' : 'mention') : part)).filter((part) => part !== '');
/** What stands before the first word of a sentence. */
const BEGINS = /(^|[.!?] )$/;

/** A line that may name {actions} and changes often. The page is only touched when it says something else. */
export class LiveLine {
  readonly node = el('span');
  private shown = '';

  text(text: string): void {
    if (text !== this.shown) this.node.replaceChildren(...withKeys((this.shown = text)));
  }
}
