/**
 * Steering wheels and pedals that work without being set up. Anything that is not in here the player shows to the game on the controls
 * screen: src/input/WheelSetup.ts.
 *
 * Where this comes from (read December 2026, none of it was tried on a real wheel by us): which axis is what comes from hardware readouts and
 * drivers that others have published: github.com/erikg/g920-mac (G920), Planda64/G923-Visualizer (G923), nondebug/g29-wheel-demo and
 * sonik-br/lgff_wheel_adapter (G29, G27, G25, Driving Force GT), mescon/logitech-rs50-linux-driver (RS50, G PRO), renaudallard/crossover-wheel (T150),
 * Kimplul/hid-tmff2 (other Thrustmaster wheels), melroy89/fanatec-test-drive and gotzl/hid-fanatecff (Fanatec), mstumberger/moza-xinput-bridge (MOZA),
 * docs.simucube.com, berarma/oversteer and the Linux kernel. The numbers of the axes follow from the source code of the browsers. Buttons: the
 * same places and docs.librecorsa.org/porting/wheel-hardware. Only what two of them agree on, or what somebody has measured, has a layout
 * here. The others are only known by name.
 */
import type { Action } from './controls';

/** Parts of a wheel or a set of pedals, by the names that src/input/parts.ts explains. */
export interface Axes {
  throttle?: string;
  brake?: string;
  /** Up, right, down and left on the direction pad. */
  pad?: readonly [up: string, right: string, down: string, left: string];
}

export interface KnownWheel {
  name: string;
  /** False for pedals that have a plug of their own. */
  steers: boolean;
  /**
   * How far it turns from one end to the other, degrees, unless the player has set something else in the maker's software. No browser tells.
   * The big ones can turn further than this, but hardly anybody lets them.
   */
  rotation?: number;
  /** As the browsers number them: see numbering() in src/input/identity.ts. Without its row the player has to set the wheel up. */
  usage?: Axes;
  linux?: Axes;
  /** What its buttons are called, and what they do at first. */
  names?: Readonly<Record<string, string>>;
  does?: Readonly<Partial<Record<Action, string[]>>>;
  /** What the player has to do before it can work. */
  note?: string;
}

/** For a wheel of which nobody knows how far it turns, degrees. */
export const USUAL_ROTATION = 900;

/** A direction pad that is one axis, one that is two axes (left and right, then up and down), and one that is four buttons. */
const hat = (axis: number) => [`h${axis}u`, `h${axis}r`, `h${axis}d`, `h${axis}l`] as const;
const cross = (axis: number) => [`a${axis + 1}-`, `a${axis}+`, `a${axis + 1}+`, `a${axis}-`] as const;

// ---- What the buttons on the wheel are called, and what they do at first. What the direction pad does is in padActions(). The turn signals are on a button to the left
// and one to the right of the hub, and the horn is where a thumb finds it. Where there are too few buttons for everything, what is left out stays on the keyboard.
const PLAYSTATION = {
  names: {
    b0: 'Cross', b1: 'Square', b2: 'Circle', b3: 'Triangle', b4: 'Right paddle', b5: 'Left paddle', b6: 'R2', b7: 'L2', b8: 'Share', b9: 'Options', b10: 'R3', b11: 'L3',
  },
  does: {
    shiftUp: ['b4'], shiftDown: ['b5'], handbrake: ['b0'], engineBrake: ['b1'], stability: ['b1'], camera: ['b2'], reset: ['b3'], signalRight: ['b6'], signalLeft: ['b7'],
    map: ['b8'], pause: ['b9'], trailer: ['b10'], horn: ['b11'],
  },
};
/** The newer ones have a few more around their red dial. */
const WITH_DIAL = {
  names: { ...PLAYSTATION.names, b19: 'Plus', b20: 'Minus', b23: 'Enter' },
  does: { ...PLAYSTATION.does, gearbox: ['b19'], mirrors: ['b20'], instruments: ['b23'] },
};
const XBOX = {
  names: { b0: 'A', b1: 'B', b2: 'X', b3: 'Y', b4: 'Right paddle', b5: 'Left paddle', b6: 'Menu', b7: 'View', b8: 'RSB', b9: 'LSB' },
  does: { // the map has a button in the menu
    shiftUp: ['b4'], shiftDown: ['b5'], handbrake: ['b0'], camera: ['b1'], engineBrake: ['b2'], stability: ['b2'], reset: ['b3'], pause: ['b6'], horn: ['b7'],
    signalRight: ['b8'], signalLeft: ['b9'],
  },
};
/** The same letters in another order. */
const PRO = {
  names: { b0: 'A', b1: 'X', b2: 'B', b3: 'Y', b4: 'Right paddle', b5: 'Left paddle', b6: 'RT', b7: 'LT', b8: 'View', b9: 'Menu', b10: 'RSB', b11: 'LSB' },
  does: PLAYSTATION.does,
};
const PADDLES = { names: { b4: 'Right paddle', b5: 'Left paddle' }, does: { shiftUp: ['b4'], shiftDown: ['b5'] } };
/** Thrustmaster counts the left paddle first. Its other buttons depend on the rim: these are on those with the marks of a PlayStation. */
const LEFT_FIRST = { names: { b0: 'Left paddle', b1: 'Right paddle' }, does: { shiftUp: ['b1'], shiftDown: ['b0'] } };
const THRUSTMASTER = {
  names: { ...LEFT_FIRST.names, b2: 'Triangle', b3: 'Square', b4: 'Circle', b5: 'Cross', b6: 'Share', b7: 'Options', b8: 'R2', b9: 'L2', b10: 'L3', b11: 'R3' },
  does: {
    ...LEFT_FIRST.does, reset: ['b2'], engineBrake: ['b3'], stability: ['b3'], camera: ['b4'], handbrake: ['b5'], map: ['b6'], pause: ['b7'], signalRight: ['b8'],
    signalLeft: ['b9'], horn: ['b10'], trailer: ['b11'],
  },
};
const MOZA = { names: { b12: 'Left paddle', b13: 'Right paddle' }, does: { shiftUp: ['b13'], shiftDown: ['b12'] } };

// ---- Pedals and direction pad. "A2-" rests at +1 and goes to -1, "A2+" the other way round.
const G29: Partial<KnownWheel> = { usage: { throttle: 'A2-', brake: 'A5-', pad: hat(9) }, linux: { throttle: 'A2-', brake: 'A3-', pad: cross(4) } };
const G920: Partial<KnownWheel> = { usage: { throttle: 'A1-', brake: 'A2-', pad: hat(9) }, linux: { throttle: 'A1-', brake: 'A2-', pad: cross(4) } };
const G_PRO: Partial<KnownWheel> = { usage: { throttle: 'A3+', brake: 'A4+', pad: hat(9) } };
const T_SERIES: Partial<KnownWheel> = { usage: { throttle: 'A5-', brake: 'A1-', pad: hat(9) } };
const FANATEC: Partial<KnownWheel> = { usage: { throttle: 'A2-', brake: 'A5-', pad: hat(9) }, ...PADDLES };
const MOZA_BASE: Partial<KnownWheel> = { usage: { throttle: 'A2+', brake: 'A5+', pad: ['b4', 'b5', 'b6', 'b7'] }, ...MOZA };
const MOZA_PEDALS: Partial<KnownWheel> = { usage: { throttle: 'A3+', brake: 'A4+' } };

const G_HUB = 'Start Logitech G HUB, then plug the wheel in again. If that does not help, set the switch on the wheel to PS3.';
const DRIVER = 'Install the driver from Thrustmaster, then plug the wheel in again. Without it nobody can see the pedals.';

const wheel = (name: string, rotation: number | undefined, ...rest: Partial<KnownWheel>[]): KnownWheel => Object.assign({ name, steers: true, ...(rotation ? { rotation } : {}) }, ...rest);
const pedals = (name: string, ...rest: Partial<KnownWheel>[]): KnownWheel => Object.assign({ name, steers: false }, ...rest);

/** By maker and model, as USB numbers them. */
export const WHEELS: Readonly<Record<string, KnownWheel>> = {
  '046d-c24f': wheel('Logitech G29', 900, G29, WITH_DIAL),
  '046d-c266': wheel('Logitech G923', 900, { usage: G29.usage! }, WITH_DIAL),
  '046d-c29b': wheel('Logitech G27', 900, G29, PADDLES),
  '046d-c299': wheel('Logitech G25', 900, G29, PADDLES),
  '046d-c262': wheel('Logitech G920', 900, G920, XBOX),
  '046d-c26e': wheel('Logitech G923', 900, G920, XBOX),
  '046d-c268': wheel('Logitech G PRO', 900, G_PRO, PRO),
  '046d-c272': wheel('Logitech G PRO', 900, G_PRO, PRO),
  '046d-c276': wheel('Logitech RS50', 900, G_PRO, PRO),
  '046d-c29a': wheel('Logitech Driving Force GT', 900, { usage: G920.usage!, linux: { ...G920.linux, pad: cross(3) } }, PLAYSTATION),
  '046d-c298': wheel('Logitech Driving Force Pro', 900, { linux: { throttle: 'A1-', brake: 'A2-', pad: cross(3) } }, PADDLES),
  // a wheel that waits for its maker's software, or whose switch is set for a console, does not show its pedals
  '046d-c294': wheel('Logitech wheel', 270, { note: G_HUB }),
  '046d-c260': wheel('Logitech G29', 900, { note: G_HUB }),
  '046d-c267': wheel('Logitech G923', 900, { note: G_HUB }),
  '046d-c295': wheel('Logitech MOMO Force', 270, { linux: { throttle: 'A1-', brake: 'A2-' } }, LEFT_FIRST),
  '046d-ca03': wheel('Logitech MOMO Racing', 270, { linux: { throttle: 'A1-', brake: 'A2-' } }, LEFT_FIRST),

  '044f-b677': wheel('Thrustmaster T150', 1080, T_SERIES, { linux: { throttle: 'A2-', brake: 'A1-', pad: cross(4) } }, THRUSTMASTER),
  '044f-b66e': wheel('Thrustmaster T300', 1080, T_SERIES, THRUSTMASTER),
  '044f-b66f': wheel('Thrustmaster T300 with F1 rim', 1080, T_SERIES, LEFT_FIRST),
  '044f-b65e': wheel('Thrustmaster T500', 1080, T_SERIES, THRUSTMASTER),
  '044f-b696': wheel('Thrustmaster T248 or T128', 900, T_SERIES, LEFT_FIRST),
  '044f-b67f': wheel('Thrustmaster TMX', 900, T_SERIES, LEFT_FIRST),
  '044f-b669': wheel('Thrustmaster TX', 900, T_SERIES, LEFT_FIRST),
  '044f-b689': wheel('Thrustmaster TS-PC', 1080, T_SERIES, LEFT_FIRST),
  '044f-b692': wheel('Thrustmaster TS-XW', 1080, LEFT_FIRST),
  '044f-b668': wheel('Thrustmaster T80', 240),
  '044f-b66a': wheel('Thrustmaster T80', 240),
  '044f-b66d': wheel('Thrustmaster wheel', 1080, { note: 'Set the switch on the wheel to PS3 or PC. Then plug the wheel in again.' }),
  '044f-b65d': wheel('Thrustmaster wheel', 1080, { note: DRIVER }),
  '044f-b664': wheel('Thrustmaster TX', 900, { note: DRIVER }),
  '044f-b371': pedals('Thrustmaster T-LCM pedals'),

  '0eb7-0020': wheel('Fanatec DD', 1080, FANATEC, { linux: { throttle: 'A2-', brake: 'A5-', pad: cross(8) } }),
  '0eb7-0006': wheel('Fanatec Podium DD1', 1080, FANATEC),
  '0eb7-0007': wheel('Fanatec Podium DD2', 1080, FANATEC),
  '0eb7-0004': wheel('Fanatec ClubSport V2.5', 900, FANATEC),
  // of the older ones nobody has written down for sure which pedal is which
  '0eb7-0e03': wheel('Fanatec CSL Elite', 1080, PADDLES),
  '0eb7-0005': wheel('Fanatec CSL Elite', 1080, PADDLES),
  '0eb7-0001': wheel('Fanatec ClubSport V2', 900, PADDLES),
  '0eb7-183b': pedals('Fanatec ClubSport V3 pedals', { usage: { throttle: 'A0+', brake: 'A1+' } }),
  '0eb7-6204': pedals('Fanatec CSL Elite pedals'),
  '0eb7-6205': pedals('Fanatec CSL pedals'),
  '0eb7-6206': pedals('Fanatec CSL pedals'),

  // each of them has two numbers: drivers/hid/hid-ids.h in the source code of Linux
  '346e-0005': wheel('MOZA R3', undefined, MOZA_BASE),
  '346e-0015': wheel('MOZA R3', undefined, MOZA_BASE),
  '346e-0004': wheel('MOZA R5', undefined, MOZA_BASE),
  '346e-0014': wheel('MOZA R5', undefined, MOZA_BASE),
  '346e-0002': wheel('MOZA R9', undefined, MOZA_BASE),
  '346e-0012': wheel('MOZA R9', undefined, MOZA_BASE),
  '346e-0006': wheel('MOZA R12', undefined, MOZA_BASE),
  '346e-0016': wheel('MOZA R12', undefined, MOZA_BASE),
  '346e-0000': wheel('MOZA R16 or R21', undefined, MOZA_BASE),
  '346e-0010': wheel('MOZA R16 or R21', undefined, MOZA_BASE),
  '346e-0001': pedals('MOZA CRP pedals', MOZA_PEDALS),
  '346e-0003': pedals('MOZA SR-P pedals', MOZA_PEDALS),

  // these only steer; their pedals have a plug of their own
  '16d0-0d61': wheel('Simucube 2 Sport', undefined, { usage: {} }),
  '16d0-0d60': wheel('Simucube 2 Pro', undefined, { usage: {} }),
  '16d0-0d5f': wheel('Simucube 2 Ultimate', undefined, { usage: {} }),
  '16d0-0d5a': wheel('Simucube 1', undefined, { usage: {} }),
  '3416-0301': wheel('Cammus C5', undefined, { usage: {} }),

  // nobody has written down which axis is what
  '0483-0522': wheel('Simagic Alpha', undefined),
  '11ff-3245': wheel('PXN wheel', 900),
  '3416-1018': pedals('Cammus pedals'),
  '10c4-8b02': pedals('Heusinkveld pedals'),
  '0f0d-00a4': wheel('Hori Racing Wheel Apex', 270),
};

/**
 * What the direction pad of a wheel does at first: it looks around, and up does the first of these things that no button does. In the view from all
 * around up and down go closer and further away, unless up is needed to get out of that view.
 *
 * In the 4x4s the button for the trailer of the truck, if there is one, gives the pad, the button of the parking brake and the paddles a second meaning while it is held.
 */
export function padActions([up, right, down, left]: NonNullable<Axes['pad']>, buttons: KnownWheel['does'] = {}): Partial<Record<Action, string[]>> {
  const free = (['camera', 'autodrive', 'trailer', 'instruments'] as const).find((a) => !buttons[a])!;
  const [lead] = buttons.trailer ?? [];
  const pair = (part: string | undefined): string[] => (lead && part ? [`${lead}&${part}`] : []);
  return {
    [free]: [up], lookRight: [right], lookBack: [down], lookLeft: [left], ...(free === 'camera' ? {} : { zoomIn: [up], zoomOut: [down] }),
    driveMode: pair(up), lockers: pair(right), hillDescent: pair(down), tirePressure: pair(left), winch: pair(buttons.handbrake?.[0]), cableIn: pair(buttons.shiftUp?.[0]), cableOut: pair(buttons.shiftDown?.[0]),
  };
}

/**
 * What is known about any wheel that browsers take for a gamepad: some makers build them that way. It has the buttons of one, and its pedals are the
 * triggers. The one from Hori turns by 270 degrees, says its manual, and so do other small wheels. One that turns further than this steers too calmly
 * until the player says how far, but never too sharply.
 */
export const GAMEPAD_WHEEL: Partial<KnownWheel> = {
  rotation: 270,
  names: {
    b0: 'A', b1: 'B', b2: 'X', b3: 'Y', b4: 'LB', b5: 'RB', b6: 'Brake', b7: 'Throttle', b8: 'View', b9: 'Menu', b10: 'LSB', b11: 'RSB',
    b12: 'Pad up', b13: 'Pad down', b14: 'Pad left', b15: 'Pad right',
  },
};
/** And what its buttons do at first. Its paddles are mostly the bumpers. */
export const AS_GAMEPAD: Readonly<Partial<Record<Action, string[]>>> = {
  left: ['a0-'], right: ['a0+'], throttle: ['b7'], brake: ['b6'], shiftUp: ['b5'], shiftDown: ['b4'], handbrake: ['b0'], camera: ['b1'], engineBrake: ['b2'], stability: ['b2'],
  reset: ['b3'], horn: ['b8'], pause: ['b9'], signalLeft: ['b10'], signalRight: ['b11'], autodrive: ['b12'], lookRight: ['b15'], lookBack: ['b13'], lookLeft: ['b14'],
  zoomIn: ['b12'], zoomOut: ['b13'],
};
