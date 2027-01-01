/** Lists of controls, built from the settings, so they can never disagree with them. They show the keys, or the buttons of what the player has in hand. */
import type { Action } from '../config/controls';
import { is4x4, isTruck, type VehicleId } from '../vehicles/catalog';
import { el } from './dom';
import { wholeStick, wholeWheel, type PartName } from './partNames';
import { cap, dialNow, inHand, isGamepad, noKey, onlyOne, partCap, placeName, placesOf, prompts, withKeys, type Place } from './prompts';

interface Row {
  does: string;
  /** Several actions share a row when they belong together, like steering left and right. */
  actions?: Action[];
  /** For things that are not done with one key, such as dragging. It may name {actions}. With `actions` it is one more way to do the same. */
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
    { does: 'Steer', actions: ['left', 'right'] },
    { does: 'Reverse', how: using === 'keys' ? 'Stop, then hold the brake' : again ? 'Stop, then brake again' : 'Stop, then {shiftDown}' },
  ];
};
const PARKING_BRAKE: Row = { does: 'Parking brake', actions: ['handbrake'] };

const VIEW: Row = { does: 'Change view', actions: ['camera'] };
const backTo = (where: 'road' | 'trail'): Row => ({ does: `Back on the ${where}`, actions: ['reset'] });
/** What a 4x4 has on top of a car. */
const SWITCHES: Row[] = [
  { does: 'Lockers', actions: ['lockers'] }, { does: 'Hill descent control', actions: ['hillDescent'] }, { does: 'Tire pressure', actions: ['tirePressure'] }, { does: 'Winch', actions: ['winch'] },
];

/**
 * What a new player needs with this vehicle, for the start screen, the most important things first: a low window has no room for the last ones. Down to auto-drive the list
 * is there in every window of a laptop (start.css sees to that). The map and help have buttons there, and the menu has one on the driving display. For a run on a trail the switches of a 4x4 come before
 * what one needs among others, and auto-drive is not to be had.
 */
export const firstControls = (vehicle: VehicleId, onTrail = false): Row[] => {
  const [truck, four] = [isTruck(vehicle), is4x4(vehicle)];
  return [
    ...pedalsAndWheel(),
    ...(truck ? [{ does: 'Engine brake', actions: ['engineBrake'] }] satisfies Row[] : []),
    ...(four ? [{ does: 'Drive: 2H, 4H, 4L', actions: ['driveMode'] }] satisfies Row[] : []),
    ...(onTrail ? SWITCHES : []),
    ...(onTrail ? [backTo('trail'), VIEW] : [VIEW, backTo('road')]),
    ...(onTrail ? [] : [{ does: 'Auto-drive', actions: ['autodrive'] }] satisfies Row[]),
    { does: 'Turn signals', actions: ['signalLeft', 'signalRight'] },
    { does: 'Horn', actions: ['horn'] },
    ...(four && !onTrail ? SWITCHES : []),
    PARKING_BRAKE,
    ...(truck ? [{ does: 'Mirrors', actions: ['mirrors'] }, { does: 'Uncouple the trailer', actions: ['trailer'] }] satisfies Row[] : []),
    { does: 'Shift by hand', actions: ['shiftUp', 'shiftDown'] },
    ...(truck ? [] : [{ does: 'Stability control', actions: ['stability'] }] satisfies Row[]),
  ];
};

/** What looks after itself, and can be switched by hand as well. */
export const automaticControls = (): Row[] => [
  { does: 'Headlights', actions: ['headlights'] },
  { does: 'High beams', actions: ['highBeams'] },
  { does: 'Windshield wipers', actions: ['wipers'] },
];

/** What one tells the others on the road with. */
export const signalControls = (): Row[] => [
  { does: 'Turn signals, left and right', actions: ['signalLeft', 'signalRight'] },
  { does: 'Hazard lights', actions: ['hazards'] },
  { does: 'Horn', actions: ['horn'] },
];

/** This group has its place in the help beside what else there is to say about these vehicles. */
export const ONLY_4X4 = 'Only in the 4x4s';

/** Everything, for the help panel. The controls screen has the same groups. */
export const allControls = (): Group[] => [
  {
    title: 'Driving',
    rows: [
      ...pedalsAndWheel(),
      PARKING_BRAKE,
      { does: 'Shift up, down by hand', actions: ['shiftUp', 'shiftDown'] },
      { does: 'Automatic or manual shifting', actions: ['gearbox'] },
      { does: 'Stability control (car, 4x4)', actions: ['stability'] },
      { does: 'Auto-drive', actions: ['autodrive'] },
    ],
  },
  {
    title: 'Only in the truck',
    rows: [
      { does: 'Engine brake: off, 1, 2, 3', actions: ['engineBrake'] },
      { does: 'Uncouple the trailer', actions: ['trailer'] },
      { does: 'Mirrors', actions: ['mirrors'] },
      { does: 'Anti-lock and traction control', actions: ['antiLock'] },
    ],
  },
  {
    title: ONLY_4X4,
    rows: [
      { does: 'Drive: 2H, 4H, 4L', actions: ['driveMode'] },
      { does: 'Lockers: off, rear, both', actions: ['lockers'] },
      { does: 'Hill descent control', actions: ['hillDescent'] },
      { does: 'Tire pressure', actions: ['tirePressure'] },
      { does: 'Winch: hook on, let go', actions: ['winch'] },
      { does: 'Cable: pull in, let out', actions: ['cableIn', 'cableOut'] },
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
      { does: 'Zoom in, out (all around)', actions: ['zoomIn', 'zoomOut'], ...(inHand() === 'keys' && { how: 'scroll' }) },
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
    title: 'Lights, horn and wipers',
    rows: [
      { does: 'Headlights, high beams, wipers', actions: ['headlights', 'highBeams', 'wipers'] },
      ...signalControls(),
    ],
  },
  {
    title: 'Getting around',
    rows: [
      backTo('road'),
      { does: 'Route map', actions: ['map'] },
      { does: 'Next, previous landmark', actions: ['nextLandmark', 'previousLandmark'] },
      { does: 'Menu', actions: ['pause'] },
      { does: 'Help', actions: ['help'] },
      { does: 'Sound on, off', actions: ['sound'] },
      { does: 'Frame rate', actions: ['stats'] },
    ],
  },
];

/** The actions of these groups, for the controls screen. */
export const groupsOfActions = (): { title: string; actions: Action[] }[] =>
  allControls().map(({ title, rows }) => ({ title, actions: rows.flatMap((row) => row.actions ?? []) }));

/**
 * "A D or left right": the first key of every action, then the second key of every action. If only some of them have one, the places of the others are
 * marked, so that nobody takes the key for something else than it does. While the player has a gamepad or a wheel in hand, "Key" stands before what is on
 * the keyboard: B and X are on both.
 */
function capsFor(actions: Action[]): Node[] {
  const out: Node[] = [];
  const seen = new Set<string>();
  const isNew = (name: string) => !seen.has(name) && !seen.has(name.replace(/^Num (?=\D)/, '')) && !!seen.add(name); // plus and minus are on the number pad as well
  const isApart = (place?: Place): boolean => place?.board === 'keys' && inHand() !== 'keys';
  const places = actions.map((a) => placesOf(a));
  for (let k = 0; k < Math.max(...places.map((list) => list.length)); k++) {
    const now = places.map((list) => list[k]);
    const caps = now.map((place, i) => place && cap(place, actions[i]));
    if (!now.filter((place, i) => place && isNew(placeName(place, actions[i], onlyOne(place, actions[i])))).length) continue;
    const whole = bothWays(now, actions.includes('left'));
    const each = caps.flatMap((c, i) => [!k && isApart(now[i]) && !isApart(now[i - 1]) ? 'Key' : null, c ?? noKey(k ? '' : 'No key')]);
    // what belongs together stays together if there is no room for all of it side by side
    out.push(el('span', {}, out.length ? 'or' : null, ...(whole ? [partCap(whole)] : each)));
  }
  return out.length ? out : [noKey('No key')];
}

/** Left and right on the same stick, or on a steering wheel if that `steers`, are one thing to a player. */
function bothWays([a, b, ...more]: (Place | undefined)[], steers: boolean): PartName | null {
  if (!a || !b || more.length || a.board === 'keys' || a.board !== b.board || a.code[0] !== 'a' || a.code.slice(0, -1) !== b.code.slice(0, -1)) return null;
  const axis = parseInt(a.code.slice(1), 10);
  if (isGamepad(a.board)) return a.board === 'pad' || axis < 2 ? wholeStick(axis) : null; // which one the others are nobody knows if the browser does not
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
    this.node.replaceChildren(...this.rows().map(({ does, actions, how }) => el('div', {},
      el('dt', {}, does),
      el('dd', {}, ...(actions ? capsFor(actions) : []), ...withKeys(actions && how ? `or ${how}` : how ?? '')),
    )));
  }
}
