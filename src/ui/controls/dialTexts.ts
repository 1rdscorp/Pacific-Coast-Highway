/** What the sliders and switches of the controls screen say, and on which of its pages they are. The type sees to it that a new one gets a text. */
import type { DialName } from '../../config/controls';

export type DialPage = 'keyboard' | 'gamepad' | 'wheel' | 'view';

export interface DialText {
  on: DialPage[];
  name: string;
  /** What the player gets at the two ends of the slider. A switch has none. */
  ends?: [least: string, most: string];
  /** One sentence, if the name does not say it all: what one will notice. */
  says?: string;
  show(value: number): string;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const degrees = (value: number): string => `${Math.round(value)}°`;
const onOff = (value: number): string => (value ? 'On' : 'Off');

const SEAT_VIEW: Omit<DialText, 'on'> = {
  name: "View from the driver's seat", ends: ['Narrow', 'Wide'], says: 'How much you see at once, from top to bottom.', show: degrees,
};

export const DIAL_TEXTS: Record<DialName, DialText> = {
  keySteering: { on: ['keyboard'], name: 'Steering', ends: ['Slow', 'Quick'], says: 'How fast the wheel turns while you hold a key.', show: percent },
  keyPedals: { on: ['keyboard'], name: 'Pedals', ends: ['Gentle', 'Quick'], says: 'How fast a pedal goes down while you hold a key.', show: percent },
  stickSteering: { on: ['gamepad'], name: 'Steering', ends: ['Calm', 'Direct'], says: 'How strongly small movements of the stick steer.', show: percent },
  stickDeadZone: { on: ['gamepad'], name: 'Dead zone', ends: ['None', 'Large'], says: 'Raise it if you drift without touching the stick.', show: percent },
  vibration: { on: ['gamepad'], name: 'Vibration', ends: ['Off', 'Strong'], show: percent },
  wheelSteering: { on: ['wheel'], name: 'Steering around the middle', ends: ['Calm', 'Direct'], says: 'At 100%, the wheel on the screen turns as yours does.', show: percent },
  brakePressure: { on: ['wheel'], name: 'Brake pedal', ends: ['Light', 'Firm'], says: 'How hard you have to press for full braking.', show: percent },
  wheelForce: { on: ['wheel'], name: 'Feedback', ends: ['Off', 'Strong'], says: 'How strong everything is that you feel in your wheel.', show: percent },
  wheelStiffness: { on: ['wheel'], name: 'Stiffness', ends: ['Light', 'Stiff'], says: 'How heavy your wheel is to turn, and how firmly it returns to the middle.', show: percent },
  roadFeel: { on: ['wheel'], name: 'Road feel', ends: ['Off', 'Strong'], says: 'How much the yellow line, gravel and sliding tires shake your wheel.', show: percent },
  brakeReverses: { on: ['wheel'], name: 'Reverse with the brake', says: 'Stop, let go, then press the brake again to back up.', show: onOff },
  seatView: { on: ['view'], ...SEAT_VIEW },
  truckSeatView: { on: ['view'], ...SEAT_VIEW }, // the page shows the one for the vehicle that is there
  headMovement: { on: ['view'], name: 'Head movement', ends: ['Still', 'Lively'], says: 'In bends and when you brake. Turn it down if you feel unwell.', show: percent },
  mouseLook: { on: ['view'], name: 'Looking with the mouse', ends: ['Slow', 'Fast'], show: percent },
  stickLook: { on: ['gamepad', 'view'], name: 'Looking with a stick or keys', ends: ['Slow', 'Fast'], show: percent },
  invertLook: { on: ['gamepad', 'view'], name: 'Look up and down reversed', says: 'Pull back to look up, as in an airplane.', show: onOff },
};

export const dialsOn = (page: DialPage): DialName[] => (Object.keys(DIAL_TEXTS) as DialName[]).filter((name) => DIAL_TEXTS[name].on.includes(page));
