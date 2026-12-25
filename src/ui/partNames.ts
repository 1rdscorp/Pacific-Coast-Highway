/**
 * The parts of gamepads and steering wheels as players know them: what they are called, and what is printed or drawn on them. Browsers give the
 * buttons of all usual gamepads the same numbers (src/input/parts.ts), whatever their makers print on them. The drawings are the game's own.
 */

/**
 * Letters as on most gamepads for computers, the same letters in other places, as on Nintendo's, or words for the four shapes on Sony's. The shapes
 * themselves belong to Sony, so the game does not draw them. The newer ones of Sony have a button called Create where the older ones have Share.
 */
export type Prints = 'letters' | 'swapped' | 'words' | 'words and Create';
export const inWords = (prints: Prints): boolean => prints === 'words' || prints === 'words and Create';

/** `id` is what the browser calls the gamepad. It has the number of its maker in it, or its name. */
export function printsOn(id: string): Prints {
  if (/\b0?54c\b.*\b0?(ce6|df2)\b|dualsense/i.test(id)) return 'words and Create';
  if (/\b0?54c\b|playstation|dualshock|^wireless controller/i.test(id)) return 'words';
  return /\b0?57e\b|nintendo|joy-?con|^pro controller/i.test(id) ? 'swapped' : 'letters';
}

export interface PartName {
  /** In words, for a sentence: "left bumper". */
  says: string;
  /** What is printed on it, if that says it best. */
  print?: string;
  /** Otherwise a drawing: the inside of an SVG of 24 by 24, in the colour of the text around it. */
  icon?: string;
  /** Its outline, as a class name: `round` for buttons, `bumper` and `trigger` with a side, `bare` for drawings that have an outline of their own. */
  look: string;
}

const line = (d: string): string => `<path class="line" d="${d}"/>`;
const SHAPES = ['Cross', 'Circle', 'Square', 'Triangle'];
const FACES: Record<Prints, readonly string[]> = { letters: ['A', 'B', 'X', 'Y'], swapped: ['B', 'A', 'Y', 'X'], words: SHAPES, 'words and Create': SHAPES };
/** Left and right bumper, left and right trigger. */
const NUMBERED = ['L1', 'R1', 'L2', 'R2'];
const SHOULDERS: Record<Prints, readonly string[]> = {
  letters: ['LB', 'RB', 'LT', 'RT'], swapped: ['L', 'R', 'ZL', 'ZR'], words: NUMBERED, 'words and Create': NUMBERED,
};
/** The two small buttons in the middle. On Sony's they have names, on the others only signs. */
const SMALL: Record<Prints, readonly [PartName, PartName]> = {
  letters: [
    { says: 'View button', icon: line('M9.6 14.4H5V6h10.4v4.2M9.6 10.2H19v8H9.6z'), look: 'round' },
    { says: 'Menu button', icon: line('M6.4 8h11.2M6.4 12h11.2M6.4 16h11.2'), look: 'round' },
  ],
  words: [{ says: 'Share button', print: 'Share', look: '' }, { says: 'Options button', print: 'Options', look: '' }],
  'words and Create': [{ says: 'Create button', print: 'Create', look: '' }, { says: 'Options button', print: 'Options', look: '' }],
  swapped: [{ says: 'minus button', print: '-', look: 'round' }, { says: 'plus button', print: '+', look: 'round' }],
};

/** Small arrowheads around a stick or a wheel, and one arm of a direction pad. */
const HEADS = { up: 'M12 .4l3.4 3.8H8.6z', right: 'M23.6 12l-3.8 3.4V8.6z', down: 'M12 23.6l-3.4-3.8h6.8z', left: 'M.4 12l3.8-3.4v6.8z' };
const ARMS = { up: 'M9 3h6v6l-3 3-3-3z', right: 'M21 9v6h-6l-3-3 3-3z', down: 'M15 21H9v-6l3-3 3 3z', left: 'M3 15V9h6l3 3-3 3z' };
type Way = keyof typeof HEADS;
const heads = (...ways: Way[]): string => ways.map((way) => `<path d="${HEADS[way]}"/>`).join('');
const letter = (text: string): string => `<text x="12" y="15.4" font-size="9.5">${text}</text>`;
const RING = '<circle class="line" cx="12" cy="12" r="6.7"/>';

const stick = (side: 'left' | 'right', ...ways: Way[]): PartName => ({
  says: `${side} stick${ways.length === 1 ? ` ${ways[0]}` : ''}`, icon: RING + letter(side === 'left' ? 'L' : 'R') + heads(...ways), look: 'bare',
});
const pressed = (side: 'left' | 'right', prints: Prints): PartName => ({
  says: `${side} stick pressed`, icon: `${RING}${letter(side === 'left' ? 'L' : 'R')}<path d="M12 6.2L8.2 1h7.6z"/>`, look: 'bare',
  ...(inWords(prints) && { print: side === 'left' ? 'L3' : 'R3', icon: undefined, look: 'round' }),
});
const directionPad = (way: Way): PartName => ({ says: `direction pad ${way}`, icon: `${line('M9 3h6v6h6v6h-6v6H9v-6H3V9h6z')}<path d="${ARMS[way]}"/>`, look: 'bare' });
const wheel = (...ways: ('left' | 'right')[]): PartName => ({
  says: `steering wheel${ways.length === 1 ? ` to the ${ways[0]}` : ''}`,
  icon: `${RING}${line('M5.8 11.4h4.4M13.8 11.4h4.4M12 14v4.4')}<circle cx="12" cy="12" r="2.3"/>${heads(...ways)}`,
  look: 'bare',
});

const HAT: Record<string, Way> = { u: 'up', r: 'right', d: 'down', l: 'left' };
/** The two ways of an axis: sticks and wheels go to the left and up at first. */
const wayOf = (axis: number, end: string): Way => (axis % 2 ? (end === '-' ? 'up' : 'down') : end === '-' ? 'left' : 'right');

/** A part of a gamepad whose buttons the browser knows. */
export function padPart(part: string, prints: Prints): PartName {
  const k = parseInt(part.slice(1), 10);
  if (part[0] === 'a' && k < 4) return stick(k < 2 ? 'left' : 'right', wayOf(k, part.at(-1)!));
  if (part[0] !== 'b') return otherPart(part, null);
  if (k < 4) {
    const face = FACES[prints][k]!;
    return inWords(prints) ? { says: `${face.toLowerCase()} button`, print: face, look: '' } : { says: `${face} button`, print: face, look: 'round' };
  }
  if (k < 8) {
    const [side, kind] = [k % 2 ? 'right' : 'left', k < 6 ? 'bumper' : 'trigger'];
    return { says: `${side} ${kind}`, print: SHOULDERS[prints][k - 4], look: `${kind} ${side}` };
  }
  if (k < 10) return SMALL[prints][k - 8]!;
  if (k < 12) return pressed(k === 10 ? 'left' : 'right', prints);
  if (k < 16) return directionPad((['up', 'down', 'left', 'right'] as const)[k - 12]!);
  if (k === 16) return { says: 'home button', icon: line('M5 12.4l7-6.4 7 6.4M7.4 11v7h9.2v-7'), look: 'round' };
  if (k === 17 && inWords(prints)) return { says: 'touch pad', print: 'Touch pad', look: '' };
  return otherPart(part, null);
}

/** Both ways of one stick at once, for a list: "left stick". */
export const wholeStick = (axis: number): PartName => stick(axis < 2 ? 'left' : 'right', ...(axis % 2 ? ['up', 'down'] as const : ['left', 'right'] as const));
/** And all four. */
export const roundStick = (axis: number): PartName => stick(axis < 2 ? 'left' : 'right', 'up', 'right', 'down', 'left');
export const wholeWheel = (): PartName => wheel('left', 'right');

/**
 * A part of a steering wheel, or of a gamepad that the browser does not know. `name` is what the game knows about it (Devices.partName). Without that
 * it has only a number, or what it is for says more: the pedal of the brake is the brake pedal.
 */
export function otherPart(part: string, name: string | null, action?: string): PartName {
  const k = parseInt(part.slice(1), 10);
  const end = part.at(-1)!;
  if (part[0] === 'h') return directionPad(HAT[end] ?? 'up');
  const way = /^(?:Pad|Wheel) (up|right|down|left)$/.exec(name ?? '')?.[1] as Way | undefined;
  if (way && name!.startsWith('Pad')) return directionPad(way);
  if ((way || part[0] !== 'b') && (action === 'left' || action === 'right' || way)) return wheel((way ?? action) as 'left' | 'right');
  if (name === 'Throttle' || (part[0] !== 'b' && action === 'throttle')) return named('Gas pedal');
  if (name === 'Brake' || (part[0] !== 'b' && action === 'brake')) return named('Brake pedal');
  if (name?.length === 1) return { says: `${name} button`, print: name, look: 'round' };
  if (SHAPES.includes(name ?? '')) return { says: `${name!.toLowerCase()} button`, print: name!, look: '' };
  return named(name ?? (part[0] === 'b' ? `Button ${k + 1}` : part[0] === 'A' ? `Pedal ${k + 1}` : `Lever ${k + 1}, ${wayOf(k, end)}`));
}

/** A part of a gamepad that the browser does not know. Its left stick is nearly always the first two axes. */
export function strangePart(part: string, name: string | null): PartName {
  const k = parseInt(part.slice(1), 10);
  if (part[0] === 'a' && k < 2) return stick('left', wayOf(k, part.at(-1)!));
  return part[0] === 'A' ? named(`Trigger ${k + 1}`) : otherPart(part, name);
}

export const named = (name: string): PartName => ({ says: name, print: name, look: '' });
