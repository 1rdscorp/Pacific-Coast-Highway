/** Lists of controls, built from the key settings so they can never disagree with them. */
import { DEFAULT_KEYS, type Action } from '../config/controls';
import type { VehicleId } from '../vehicles/catalog';
import { el } from './dom';

interface Row {
  does: string;
  /** Several actions share a row when they belong together, like steering left and right. */
  actions?: Action[];
  /** For things that are not done with one key, such as dragging. */
  how?: string;
}

const PEDALS_AND_WHEEL: Row[] = [
  { does: 'Accelerate', actions: ['throttle'] },
  { does: 'Brake, harder when held', actions: ['brake'] },
  { does: 'Reverse', how: 'Stop, then hold the brake' },
  { does: 'Steer', actions: ['left', 'right'] },
  { does: 'Parking brake', actions: ['handbrake'] },
];

/** What a new player needs with this vehicle, for the start screen. The map has a button there, and the menu has one on the driving display. */
export const firstControls = (vehicle: VehicleId): Row[] => [
  ...PEDALS_AND_WHEEL,
  { does: 'Shift by hand', actions: ['shiftUp', 'shiftDown'] },
  ...(vehicle === 'car' ? [
    { does: 'Stability control', actions: ['stability'] },
  ] satisfies Row[] : [
    { does: 'Engine brake', actions: ['engineBrake'] },
    { does: 'Uncouple the trailer', actions: ['trailer'] },
    { does: 'Mirrors', actions: ['mirrors'] },
  ] satisfies Row[]),
  { does: 'Auto-drive', actions: ['autodrive'] },
  { does: 'Change view', actions: ['camera'] },
  { does: 'Back on the road', actions: ['reset'] },
  { does: 'Help, all controls', actions: ['help'] },
];

/** Everything, for the controls panel. X stands there twice, because it does something else in the truck. */
export const ALL_CONTROLS: { title: string; rows: Row[] }[] = [
  {
    title: 'Driving',
    rows: [
      ...PEDALS_AND_WHEEL,
      { does: 'Shift up, down by hand', actions: ['shiftUp', 'shiftDown'] },
      { does: 'Automatic or manual shifting', actions: ['gearbox'] },
      { does: 'Stability control (car)', actions: ['stability'] },
      { does: 'Auto-drive', actions: ['autodrive'] },
    ],
  },
  {
    title: 'Only in the truck',
    rows: [
      { does: 'Engine brake: off, 1, 2, 3', actions: ['engineBrake'] },
      { does: 'Uncouple the trailer', actions: ['trailer'] },
      { does: 'Mirrors', actions: ['mirrors'] },
      { does: 'Anti-lock and traction control', actions: ['stability'] },
    ],
  },
  {
    title: 'Looking around',
    rows: [
      { does: 'Chase or hood view', actions: ['camera'] },
      { does: 'Look around', how: 'Drag' },
      { does: 'Fly, or back to driving', actions: ['fly'] },
      { does: 'Fly ahead, back, sideways', how: 'Driving keys' },
      { does: 'Fly up, down', actions: ['flyUp', 'flyDown'] },
      { does: 'Fly faster', actions: ['flyFast'] },
      { does: 'Set the flying speed', how: 'Scroll' },
    ],
  },
  {
    title: 'Getting around',
    rows: [
      { does: 'Back on the road', actions: ['reset'] },
      { does: 'Route map', actions: ['map'] },
      { does: 'Next landmark', actions: ['nextLandmark'] },
      { does: 'Previous landmark', actions: ['previousLandmark'] },
      { does: 'Menu', actions: ['pause'] },
      { does: 'Help, all controls', actions: ['help'] },
      { does: 'Frame rate', actions: ['stats'] },
    ],
  },
];

const KEY_NAMES: Record<string, string> = { Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Shift', Backquote: '~' };
/** Arrow keys are drawn, because the road-sign font has no sideways arrows. The second word is the class that turns the drawing. */
const ARROWS: Record<string, [name: string, turn: string]> = {
  ArrowUp: ['Up arrow', 'up'], ArrowRight: ['Right arrow', 'right'], ArrowDown: ['Down arrow', 'down'], ArrowLeft: ['Left arrow', 'left'],
};

/** A drawing of one key. `code` is a KeyboardEvent.code such as "KeyW". */
function keycap(code: string): HTMLElement {
  const arrow = ARROWS[code];
  if (arrow) return el('kbd', {}, el('span', { class: 'visually-hidden' }, arrow[0]), el('i', { class: arrow[1] }));
  return el('kbd', {}, KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, ''));
}

/** The first key for an action, for buttons that show their shortcut. */
export const shortcut = (action: Action): HTMLElement => keycap(DEFAULT_KEYS[action][0]!);

/** "A D or left right": the first key of every action, then the second key of every action. */
function keysFor(actions: Action[]): (Node | string)[] {
  const out: (Node | string)[] = [];
  const seen = new Set<string>();
  for (let k = 0; k < Math.max(...actions.map((a) => DEFAULT_KEYS[a].length)); k++) {
    const caps = actions.flatMap((a) => DEFAULT_KEYS[a][k] ?? []).map(keycap).filter((cap) => !seen.has(cap.textContent!));
    if (!caps.length) continue;
    caps.forEach((cap) => seen.add(cap.textContent!));
    if (out.length) out.push('or');
    out.push(...caps);
  }
  return out;
}

export function controlsList(rows: Row[]): HTMLElement {
  return el('dl', { class: 'keys' }, ...rows.map((row) => el('div', {},
    el('dt', {}, row.does),
    el('dd', {}, ...(row.actions ? keysFor(row.actions) : [row.how!])),
  )));
}
