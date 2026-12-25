/** What the buttons of gamepads and steering wheels do in the menus. */
import type { Device, Devices } from '../input/Devices';
import type { Way } from './nearest';

/** Walking about, pressing, going back, taking a key away on the controls screen, and turning the pages of a panel. */
export type Command = Way | 'press' | 'back' | 'clear' | 'next' | 'previous';
type Commands = Readonly<Record<string, Command>>;

/** By the numbers that browsers give the buttons and the left stick of every usual gamepad. */
export const PAD: Commands = {
  b0: 'press', b1: 'back', b2: 'clear', b4: 'previous', b5: 'next',
  b12: 'up', b13: 'down', b14: 'left', b15: 'right', 'a1-': 'up', 'a1+': 'down', 'a0-': 'left', 'a0+': 'right',
};
const HAT: Record<string, Way> = { u: 'up', r: 'right', d: 'down', l: 'left' };
/**
 * By what is printed on the buttons of a steering wheel, or what they are called. Turning the wheel does nothing here: it stays where it is, and
 * would run away with every slider.
 */
const PRINTED: Commands = {
  A: 'press', Cross: 'press', B: 'back', Circle: 'back', X: 'clear', Square: 'clear', 'Right paddle': 'next', RB: 'next', 'Left paddle': 'previous', LB: 'previous',
  'Pad up': 'up', 'Pad right': 'right', 'Pad down': 'down', 'Pad left': 'left',
};
/** More buttons, and more axes, than any wheel has. */
const [BUTTONS, AXES] = [32, 16];
const PARTS = [...Array.from({ length: BUTTONS }, (_, k) => `b${k}`), ...Array.from({ length: AXES }, (_, k) => [`a${k}-`, `a${k}+`]).flat()];

const wheels = new Map<string, Commands>();

/** Null if the part does nothing in the menus. */
export function commandOf(devices: Devices, device: Device, part: string): Command | null {
  const hat = /^h\d+([urdl])$/.exec(part)?.[1];
  return hat ? HAT[hat]! : commandsOf(devices, device)[part] ?? null;
}

/** The part that does this in the menus. */
export const partFor = (devices: Devices, device: Device, command: Command): string | null =>
  Object.entries(commandsOf(devices, device)).find(([, c]) => c === command)?.[0] ?? null;

/** Whether everybody can see on the part itself what it does in the menus. Nothing says so on paddles, nor on the buttons of a wheel that nobody knows. */
export function isPrinted(devices: Devices, device: Device, part: string): boolean {
  const command = commandOf(devices, device, part);
  if (!command || command === 'next' || command === 'previous') return false;
  return part[0] === 'h' || (part[0] === 'b' && commandsOf(devices, device) === PAD) || PRINTED[devices.partName(device.board, part) ?? ''] === command;
}

function commandsOf(devices: Devices, device: Device): Commands {
  const { board, kind } = device;
  if (kind === 'pad') return PAD;
  let commands = wheels.get(board);
  if (!commands) wheels.set(board, (commands = wheel((part) => devices.partName(board, part))));
  return commands;
}

/** What the buttons of a wheel do. If nobody knows what is printed on them, the paddles say yes and no, or else the first two buttons. */
export function wheel(nameOf: (part: string) => string | null): Commands {
  const commands = Object.fromEntries(PARTS.flatMap((part): [string, Command][] => {
    const command = PRINTED[nameOf(part) ?? ''];
    return command ? [[part, command]] : [];
  }));
  const has = (command: Command) => PARTS.find((part) => commands[part] === command);
  return has('press') ? commands : { ...commands, [has('next') ?? 'b0']: 'press', [has('previous') ?? 'b1']: 'back' };
}
