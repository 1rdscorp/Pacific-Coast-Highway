/** Lists of controls, built from the settings, so they can never disagree with them. They show the keys, or the buttons of what the player has in hand. */
import type { Action } from '../config/controls';
import type { VehicleId } from '../vehicles/catalog';
import { el } from './dom';
import { wholeStick, wholeWheel, type PartName } from './partNames';
import { cap, dialNow, inHand, partCap, placesOf, prompts, withKeys, type Place } from './prompts';

interface Row {
  does: string;
  /** Several actions share a row when they belong together, like steering left and right. */
  actions?: Action[];
  /** For things that are not done with one key, such as dragging. It may name {actions}. */
  how?: string;
}
export interface Group { title: string; rows: Row[] }

/** Real pedals and triggers do what they say, and a key has to be held. */
const pedalsAndWheel = (): Row[] => {
  const using = inHand();
  const again = using === 'pad' || dialNow('brakeReverses') === 1;
  return [
    { does: 'Accelerate', actions: ['throttle'] },
    { does: using === 'keys' ? 'Brake, harder when held' : 'Brake', actions: ['brake'] },
    { does: 'Reverse', how: using === 'keys' ? 'Stop, then hold the brake' : again ? 'Stop, then brake again' : 'Stop, then {shiftDown}' },
    { does: 'Steer', actions: ['left', 'right'] },
    { does: 'Parking brake', actions: ['handbrake'] },
  ];
};

/** What a new player needs with this vehicle, for the start screen. The map and help have buttons there, and the menu has one on the driving display. */
export const firstControls = (vehicle: VehicleId): Row[] => [
  ...pedalsAndWheel(),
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
];

/** Everything, for the help panel. One action stands there twice, because it does something else in the truck. The controls screen has the same groups. */
export const allControls = (): Group[] => [
  {
    title: 'Driving',
    rows: [
      ...pedalsAndWheel(),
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
      { does: 'Next view', actions: ['camera'] },
      { does: 'Seat, hood, behind, around', actions: ['viewSeat', 'viewHood', 'viewChase', 'viewOrbit'] },
      { does: 'Look around', how: 'Drag' },
      { does: 'Look left, right', actions: ['lookLeft', 'lookRight'] },
      { does: 'Look up, down', actions: ['lookUp', 'lookDown'] },
      { does: 'Look back', actions: ['lookBack'] },
      { does: 'All around: closer, farther', actions: ['zoomIn', 'zoomOut'] },
      { does: 'Instruments on the screen', actions: ['instruments'] },
    ],
  },
  {
    title: 'Flying',
    rows: [
      { does: 'Fly, or back to driving', actions: ['fly'] },
      { does: 'Ahead, back, sideways', how: 'Like driving' },
      { does: 'Up, down', actions: ['flyUp', 'flyDown'] },
      { does: 'Faster', actions: ['flyFast'] },
      { does: 'Set the speed', how: 'Scroll' },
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
      { does: 'Help', actions: ['help'] },
      { does: 'Frame rate', actions: ['stats'] },
    ],
  },
];

/** The same groups with every action once, for the controls screen. */
export function groupsOfActions(): { title: string; actions: Action[] }[] {
  const seen = new Set<Action>();
  return allControls().map(({ title, rows }) => ({ title, actions: rows.flatMap((row) => row.actions ?? []).filter((a) => !seen.has(a) && seen.add(a)) }));
}

/** "A D or left right": the first key of every action, then the second key of every action. */
function capsFor(actions: Action[]): (Node | string)[] {
  const out: (Node | string)[] = [];
  const seen = new Set<string>();
  const places = actions.map((a) => placesOf(a));
  for (let k = 0; k < Math.max(...places.map((list) => list.length)); k++) {
    const now = places.flatMap((list, i) => (list[k] ? { place: list[k], action: actions[i]! } : []));
    const whole = bothWays(now.map(({ place }) => place), actions.includes('left'));
    const fresh = now.filter(({ place, action }) => {
      const name = cap(place, action).textContent!;
      if (seen.has(name) || seen.has(name.replace(/^Num (?=\D)/, ''))) return false; // plus and minus are on the number pad as well
      return seen.add(name);
    });
    if (!fresh.length) continue;
    if (out.length) out.push('or');
    out.push(...(whole ? [partCap(whole)] : fresh.map(({ place, action }) => cap(place, action))));
  }
  return out;
}

/** Left and right on the same stick, or on a steering wheel if that `steers`, are one thing to a player. */
function bothWays([a, b, ...more]: Place[], steers: boolean): PartName | null {
  if (!a || !b || more.length || a.board === 'keys' || a.board !== b.board || a.code[0] !== 'a' || a.code.slice(0, -1) !== b.code.slice(0, -1)) return null;
  if (a.board === 'pad') return wholeStick(parseInt(a.code.slice(1), 10));
  return steers ? wholeWheel() : null; // on some wheels the direction pad is an axis as well
}

/** A list on the page. It stays right when the player gives an action another key, or takes up a gamepad. */
export class ControlsList {
  readonly node = el('dl', { class: 'keys' });

  constructor(private readonly rows: () => Row[]) {
    prompts.on('change', () => this.write());
    this.write();
  }

  write(): void {
    this.node.replaceChildren(...this.rows().map((row) => el('div', {},
      el('dt', {}, row.does),
      el('dd', {}, ...(row.actions ? capsFor(row.actions) : withKeys(row.how!))),
    )));
  }
}
