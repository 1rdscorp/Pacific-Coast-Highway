/**
 * The parts of gamepads and steering wheels, by short names that can be saved. The numbers are those that the browser gives them:
 *   "b7"          a button, or a trigger that knows how far it is pulled
 *   "a0-", "a0+"  the two halves of an axis that rests in the middle, such as a stick or a steering wheel
 *   "A2-", "A2+"  a whole axis that rests at one end: "A2-" rests at +1 and goes to -1 when it is pressed, as many pedals do
 *   "h9u"         up on a direction pad that calls itself axis 9; r, d and l are the other ways
 *   "b4&b12"      the second of them while the first is held
 */
import { clamp } from '../core/math';

/** What the browser tells about a gamepad, or what a test pretends that it does. */
export interface PadReadings { readonly axes: readonly number[]; readonly buttons: readonly { readonly value: number; readonly pressed: boolean }[] }

/**
 * What a part reads when it is let go and when it is all the way there, if that is not what its name says. By the name of the part, or by
 * "a2" for both halves of an axis.
 */
export type Ends = Readonly<Record<string, readonly [rest: number, full: number]>>;

/** A direction pad that is one axis goes round in steps of 2/7, from -1 for up. Let go, it reads something outside -1 to 1. */
const WAYS = { u: 0, r: 2, d: 4, l: 6 } as const;
/** Its readings are never further than this from one of those steps, or from -1 and 1. */
const NEAR = 0.05;

const pieces = new Map<string, readonly string[]>();
/** What has to be down for this: one part, or two of which the first is held. */
export function partsOf(code: string): readonly string[] {
  let all = pieces.get(code);
  if (!all) pieces.set(code, (all = code.split('&')));
  return all;
}
/** The one that is held, or null if there is only one. */
export const leadOf = (code: string): string | null => (code.includes('&') ? partsOf(code)[0]! : null);

export const isButton = (part: string): boolean => part[0] === 'b';
/** Half of an axis that rests in the middle: of a stick, or of a steering wheel. */
export const isHalf = (part: string): boolean => part[0] === 'a';
/** A whole axis that rests at one end: a pedal. */
export const isWhole = (part: string): boolean => part[0] === 'A';
/** One way of a direction pad that is one axis. */
export const isWay = (part: string): boolean => part[0] === 'h';
/** The number of its button or axis. */
export const numberOf = (part: string): number => parseInt(part.slice(1), 10);

/** Which way a direction pad that is one axis points, 0 to 7 clockwise from up, or null while nobody touches it. */
export function wayOf(value: number): number | null {
  const step = Math.round((value + 1) * 3.5);
  return step >= 0 && step <= 7 && Math.abs(value - ((step * 2) / 7 - 1)) < NEAR ? step : null;
}
/** An axis that reads this can only be a direction pad that nobody touches. */
export const isIdlePad = (value: number): boolean => Math.abs(value) > 1 + NEAR;

/** How far a part is pressed or moved, 0 to 1. A part that the device does not have is never pressed. */
export const read = (pad: PadReadings, part: string, ends: Ends = {}): number => clamp(reach(pad, part, ends), 0, 1) || 0; // never minus nought

/** The same, but more than 1 if the part goes further than is known. */
export function reach(pad: PadReadings, part: string, ends: Ends = {}): number {
  const number = numberOf(part);
  const value = (isButton(part) ? pad.buttons[number]?.value : pad.axes[number]) ?? NaN;
  if (!Number.isFinite(value)) return 0;
  const last = part.at(-1)!;
  if (isWay(part)) {
    const way = wayOf(value);
    if (way === null) return 0;
    const apart = Math.abs(((way - WAYS[last as keyof typeof WAYS] + 12) % 8) - 4);
    return apart <= 1 ? 1 : 0; // up and to the right is both
  }
  const sign = last === '-' ? -1 : 1;
  const [rest, full] = ends[part] ?? (isButton(part) ? undefined : ends[part.slice(0, -1)]) ?? [isWhole(part) ? -sign : 0, sign];
  return full === rest ? 0 : (value - rest) / (full - rest);
}
