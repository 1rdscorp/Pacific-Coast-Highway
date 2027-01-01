/**
 * What the keys and buttons do before the player changes anything. The controls screen shows these lists and saves what is different
 * from them (src/input/Controls.ts).
 */

import type { VehicleKind } from '../vehicles/Vehicle';

/** Everything that a key or a button can do. */
export type Action =
  | 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'gearbox' | 'stability'
  | 'engineBrake' | 'trailer' | 'mirrors' | 'antiLock' | 'autodrive' | 'reset'
  | 'headlights' | 'highBeams' | 'wipers' | 'signalLeft' | 'signalRight' | 'hazards' | 'horn'
  | 'camera' | 'viewSeat' | 'viewHood' | 'viewChase' | 'viewOrbit' | 'instruments'
  | 'lookLeft' | 'lookRight' | 'lookUp' | 'lookDown' | 'lookBack' | 'zoomIn' | 'zoomOut'
  | 'fly' | 'flyUp' | 'flyDown' | 'flyFast'
  | 'driveMode' | 'lockers' | 'hillDescent' | 'tirePressure' | 'winch' | 'cableIn' | 'cableOut'
  | 'map' | 'help' | 'pause' | 'nextLandmark' | 'previousLandmark' | 'sound' | 'stats';

/** What each action is worked with: keys, or the parts of a gamepad or wheel. The first one is shown on buttons and in messages. */
export type Bindings = Record<Action, string[]>;

/** KeyboardEvent.code values, so the layout of the keyboard does not matter. */
export const DEFAULT_KEYS: Bindings = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  shiftUp: ['KeyE'], // E and Q also move the free camera up and down
  shiftDown: ['KeyQ'],
  gearbox: ['KeyT'],
  stability: ['KeyX'],
  engineBrake: ['KeyV'],
  trailer: ['KeyG'],
  mirrors: ['KeyZ'],
  antiLock: ['KeyX'], // the truck has no stability control, so there X is for its anti-lock brakes
  driveMode: ['KeyV'], // the first three are on keys that only the truck needs otherwise
  lockers: ['KeyG'],
  hillDescent: ['KeyZ'],
  tirePressure: ['Quote'],
  winch: ['Backslash'], // these three lie side by side
  cableIn: ['BracketRight'],
  cableOut: ['BracketLeft'],
  autodrive: ['KeyP'],
  reset: ['KeyR'],
  headlights: ['Digit5'],
  highBeams: ['Digit6'],
  wipers: ['Digit7'],
  signalLeft: ['Comma'], // in America these two have < and > on them
  signalRight: ['Period'],
  hazards: ['Digit8'],
  horn: ['KeyY'],
  camera: ['KeyC'],
  viewSeat: ['Digit1'],
  viewHood: ['Digit2'],
  viewChase: ['Digit3'],
  viewOrbit: ['Digit4'],
  instruments: ['KeyU'],
  lookLeft: ['KeyJ'],
  lookRight: ['KeyL'],
  lookUp: ['KeyI'],
  lookDown: ['KeyK'],
  lookBack: ['KeyO'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  fly: ['KeyF'],
  flyUp: ['KeyE'],
  flyDown: ['KeyQ'],
  flyFast: ['ShiftLeft', 'ShiftRight'],
  map: ['KeyM'],
  help: ['KeyH'],
  pause: ['Escape'],
  nextLandmark: ['KeyN'],
  previousLandmark: ['KeyB'],
  sound: ['Digit0'],
  stats: ['F3', 'Backquote'],
};

/**
 * An Xbox-style gamepad. Browsers give the buttons and sticks of all such gamepads the same numbers. "b7" is button 7, "a0-" and "a0+" are
 * the two ways of axis 0; src/input/parts.ts knows them all. "b4&b12" is button 12 while button 4 is held: in the 4x4s the left bumper, which only the truck needs otherwise, gives a second meaning to
 * the direction pad, A, B and X.
 */
export const DEFAULT_PAD: Bindings = {
  throttle: ['b7'], // right trigger
  brake: ['b6'], // left trigger
  left: ['a0-'], // left stick
  right: ['a0+'],
  handbrake: ['b0'], // A
  shiftUp: ['b1'], // B
  shiftDown: ['b2'], // X
  gearbox: [], // this and the trailer are only on the keyboard: the turn signals need the sides of the direction pad
  stability: ['b13'], // down on the direction pad, in the car
  engineBrake: ['b4'], // left bumper
  trailer: [],
  mirrors: ['b13'], // down on the direction pad, in the truck
  antiLock: [],
  driveMode: ['b4&b12'], // left bumper, and up on the direction pad
  lockers: ['b4&b15'],
  hillDescent: ['b4&b13'],
  tirePressure: ['b4&b14'],
  winch: ['b4&b0'],
  cableIn: ['b4&b1'],
  cableOut: ['b4&b2'],
  autodrive: ['b12'], // up on the direction pad
  reset: ['b3'], // Y
  headlights: [], // these three look after themselves, and there is no button left for them
  highBeams: [],
  wipers: [],
  signalLeft: ['b14'], // left on the direction pad
  signalRight: ['b15'], // right on the direction pad
  hazards: [],
  horn: ['b10'], // left stick pressed. Whoever steers hard does that by accident now and then: nothing but the horn may be there
  camera: ['b5'], // right bumper
  viewSeat: [],
  viewHood: [],
  viewChase: [],
  viewOrbit: [],
  instruments: [],
  lookLeft: ['a2-'], // right stick
  lookRight: ['a2+'],
  lookUp: ['a3-'],
  lookDown: ['a3+'],
  lookBack: ['b11'], // right stick pressed
  zoomIn: ['b12'], // in the view from all around, up and down on the direction pad go closer and further away
  zoomOut: ['b13'],
  fly: [],
  flyUp: ['b1'], // while flying, the buttons for shifting go up and down, as on the keyboard
  flyDown: ['b2'],
  flyFast: ['b0'],
  map: ['b8'], // the small button on the left
  help: [],
  pause: ['b9'], // the small button on the right
  nextLandmark: [],
  previousLandmark: [],
  sound: [],
  stats: [],
};

/**
 * Some actions matter only while driving, or only in one of the vehicles, or only while flying. Two of them may share a key if they never meet. Zooming
 * only matters in the view from all around. There it goes before anything on the same button that can wait until the player looks from somewhere else:
 * parking brake, gears and horn cannot, but what is 'aside' can, and so can the switches of one vehicle.
 */
type Group = 'driving' | 'aside' | 'car' | '4x4' | 'truck' | 'flying' | 'around';
const ONLY: Partial<Record<Action, Group>> = {
  handbrake: 'driving', shiftUp: 'driving', shiftDown: 'driving', gearbox: 'driving', stability: 'car', engineBrake: 'truck', trailer: 'truck', mirrors: 'truck',
  antiLock: 'truck', autodrive: 'aside', headlights: 'aside', highBeams: 'aside', wipers: 'aside', signalLeft: 'aside', signalRight: 'aside', hazards: 'aside', horn: 'driving',
  driveMode: '4x4', lockers: '4x4', hillDescent: '4x4', tirePressure: '4x4', winch: '4x4', cableIn: '4x4', cableOut: '4x4',
  instruments: 'aside', lookBack: 'aside', flyUp: 'flying', flyDown: 'flying', flyFast: 'flying', zoomIn: 'around', zoomOut: 'around',
};
const APART: Record<Group, readonly Group[]> = {
  driving: ['flying'], aside: ['flying', 'around'], car: ['truck', 'flying', 'around'], '4x4': ['truck', 'flying', 'around'], truck: ['car', '4x4', 'flying', 'around'],
  flying: ['driving', 'aside', 'car', '4x4', 'truck', 'around'], around: ['aside', 'car', '4x4', 'truck', 'flying'],
};
export const canShare = (a: Action, b: Action): boolean => {
  const [one, other] = [ONLY[a], ONLY[b]];
  return !!one && !!other && APART[one].includes(other);
};
/** Which vehicles those are that only some have. A 4x4 has all that a car has. */
const FOR: Partial<Record<Group, readonly VehicleKind[]>> = { car: ['car', '4x4'], '4x4': ['4x4'], truck: ['truck'] };
/** Whether an action is for this vehicle. */
export const suits = (a: Action, vehicle: VehicleKind): boolean => FOR[ONLY[a]!]?.includes(vehicle) ?? true;

/** Of several actions on one key: those that are meant in this vehicle, and in the view from all around or in another one. If none of them suits the vehicle it is the first one, which can say so. */
export function meant(all: readonly Action[], vehicle: VehicleKind, around: boolean): readonly Action[] {
  const [zooms, others] = [all.filter((a) => ONLY[a] === 'around'), all.filter((a) => ONLY[a] !== 'around')];
  if (around ? zooms.length : !others.length) return zooms;
  const suited = others.filter((a) => suits(a, vehicle));
  return suited.length ? suited : others.slice(0, 1);
}

/** Sliders and switches of the controls screen: the least and the most that can be set, and what they are at first. A switch is 0 or 1. */
export interface Dial { least: number; most: number; step: number; start: number }
const dial = (least: number, most: number, step: number, start: number): Dial => ({ least, most, step, start });
const onOff = (start: 0 | 1): Dial => dial(0, 1, 1, start);

export const DIALS = {
  /** Keys: how quickly the steering wheel turns and the pedals go down. 1 is as the numbers in physics.ts say. */
  keySteering: dial(0.5, 2, 0.05, 1),
  keyPedals: dial(0.5, 2, 0.05, 1),
  /** Gamepad: how strongly the wheels answer near the middle of the stick, what is taken for the middle, and how strongly it shakes. */
  stickSteering: dial(0.4, 1.6, 0.05, 1),
  stickDeadZone: dial(0, 0.3, 0.01, 0.1),
  vibration: dial(0, 1, 0.05, 0.6),
  /** Steering wheel: how strongly the vehicle's wheel follows it near the middle, 1 for one to one; and the pressure that the brake pedal wants. */
  wheelSteering: dial(0.4, 2.5, 0.05, 1),
  brakePressure: dial(0.5, 2, 0.05, 1),
  /** How strongly it pushes back, only in the Windows program: 1 is all that its motor can do in the hardest bend. */
  wheelForce: dial(0, 1, 0.05, 0.8),
  /** How heavy it is to turn, and how hard it goes back to the middle, 1 for as the vehicle is. What shakes it stays the same. */
  wheelStiffness: dial(0.2, 2, 0.05, 1),
  /** How much the yellow line, rough ground and sliding tires shake it, on top of that. */
  roadFeel: dial(0, 2, 0.05, 1),
  /** With real pedals: whether pressing the brake once more after stopping selects reverse. */
  brakeReverses: onOff(0),
  /** Looking around: with the mouse, and with the stick or the keys. */
  mouseLook: dial(0.25, 3, 0.05, 1),
  stickLook: dial(0.25, 3, 0.05, 1),
  /** Pulling the mouse or a stick back looks up, as in an airplane. */
  invertLook: onOff(0),
  /**
   * From the driver's seat: how much one sees, degrees from bottom to top, and how much the head moves with the vehicle. The truck begins with a little more
   * than the car: then the mirror on the left door is in the picture, and in it the side of the trailer. With still more its gauges would be hard to read.
   */
  seatView: dial(35, 80, 1, 55),
  truckSeatView: dial(35, 80, 1, 62),
  headMovement: dial(0, 1, 0.05, 0.5),
};
export type DialName = keyof typeof DIALS;

/**
 * What sticks, triggers and pedals are like in the hand, besides what the player sets with the dials above. All of it as shares of their way,
 * 0 to 1.
 */
export const FEEL = {
  /**
   * Steering with a stick. The last bit of its way, `end`, counts as all the way, because worn sticks do not get there. Near the middle the steering
   * follows with this share, `straight`, of what it would do in a straight line, and more and more towards the end: half of the time a thumb has to
   * hold less than a tenth of the way, and there it has to be calm. Between 0.4 and 0.75 it is equally easy to stay in the lane
   * (tests/unit/steeringByHand.test.ts has a pretended driver for that).
   */
  stick: { end: 0.05, straight: 0.55 },
  /** Looking around with a stick, likewise. Its dead zone is round, because both ways count. */
  look: { rest: 0.15, end: 0.05, straight: 0.3 },
  /** What is taken for let go, and for all the way down: triggers of a gamepad, and pedals. */
  trigger: { rest: 0.04, end: 0.04 },
  pedal: { rest: 0.03, end: 0.03 },
  /**
   * Braking with a trigger or a pedal: the brakes get its way to this power. In the car nearly all braking happens in the first third of the
   * pedal's way, so it needs a finer beginning. The valve under the pedal of the truck has that already.
   */
  brake: { car: 1.6, '4x4': 1.6, truck: 1.1 },
  /**
   * What counts as a movement, and not as trembling: of a stick or a trigger, of a pedal, and of a steering wheel, there in degrees, but at least
   * `wheelLeast` of its way from the middle to the end.
   */
  moved: { stick: 0.1, pedal: 0.06, wheel: 5, wheelLeast: 0.01 },
  /**
   * What takes over from auto-drive, from where it was when that was switched on: the stick, a pedal, and the steering wheel in degrees. More than
   * what counts as a movement, because hands may rest on the wheel.
   */
  takesOver: { stick: 0.3, pedal: 0.15, wheel: 12 },
};
