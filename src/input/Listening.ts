/**
 * Waits for the next part that somebody presses or moves, to give it something to do. A button is clear at once, and so is everything that the game
 * knows already. With any other axis one has to wait until it is let go or held still, because only then it shows where it rests: in the
 * middle like a stick, or at one end like a pedal. A direction pad gives itself away by what it reads afterwards: something that no axis reads, or
 * exactly nothing after it has been all the way over from one moment to the next.
 */
import { isIdlePad, wayOf, type PadReadings } from './parts';

/**
 * An axis has to go this far, out of 2 from one end to the other. A steering wheel does not have to be turned that far: this is an eighth of a turn or less
 * on most of them.
 */
const FAR = { any: 0.5, wheel: 0.06 };
/** It is on its way back, or somewhere else for good, when it is this far from the furthest point. */
const BACK = 0.25;
/** It is still when it has moved by no more than this for so many seconds. */
const STILL = { moves: 0.04, seconds: 0.25 };
/** Held where it is for so long, it is taken as it is, seconds. */
const PATIENCE = 0.8;
/** An axis that rests this far off the middle rests at its end. */
const AT_END = 0.7;
const PRESSED = 0.5;
const WAYS = ['u', 'r', 'd', 'l'] as const;

/**
 * What one axis has done so far: where it was at first, the furthest it has been from there, and for how long it has been still, seconds. Whether it has
 * only read -1, 0 and 1, and has left 0 since.
 */
interface Track { base: number; far: number; last: number; calm: number; stepped: boolean; left: boolean }

export class Listening {
  private readonly axes: Track[];
  /** Buttons that were down from the beginning do not count until they have been let go. */
  private readonly down: Set<number>;

  /**
   * `known` are the names of parts of which it is known what they are. `sticks`: all axes are sticks, which rest in the middle. Of others the first
   * reading tells where they rest, but a quick push of a stick is half over by then. `turns`: a steering wheel is meant, and no pedal.
   */
  constructor(start: PadReadings, private readonly known: ReadonlySet<string> = new Set(), private readonly sticks = false, private readonly turns = false) {
    this.axes = start.axes.map(track);
    this.down = new Set(start.buttons.flatMap(({ value }, k) => (value > PRESSED ? [k] : [])));
  }

  /** Once per frame. Returns the part, once it is clear which one. */
  hear(dt: number, now: PadReadings): string | null {
    for (const [k, { value }] of now.buttons.entries()) {
      if (value <= PRESSED) this.down.delete(k);
      else if (!this.down.has(k)) return `b${k}`;
    }
    for (const [k, value] of now.axes.entries()) {
      const axis = (this.axes[k] ??= track(value));
      axis.stepped &&= Number.isInteger(value);
      if (axis.stepped && value === 0 && axis.base !== 0 && !this.sticks) { // a direction pad has been let go
        if (axis.left) return `a${k}${axis.base < 0 ? '-' : '+'}`;
        axis.base = axis.far = value;
      }
      if (!this.sticks && axis.base === 0 && axis.last === 0 && value !== 0 && !isIdlePad(value)) { // its first real reading
        axis.base = axis.far = value;
        axis.left = true;
      }
      if (isIdlePad(value)) axis.base = value; // a direction pad, which may just have been let go
      axis.calm = Math.abs(value - axis.last) > STILL.moves ? 0 : axis.calm + dt;
      if (axis.calm === 0) axis.last = value;
      if (!isIdlePad(value) && Math.abs(value - axis.base) > Math.abs(axis.far - axis.base)) axis.far = value;
      const part = Math.abs(axis.far - axis.base) < (this.turns ? FAR.wheel : FAR.any) ? null : this.name(k, axis, value);
      if (part) return part;
    }
    return null;
  }

  private name(k: number, axis: Track, value: number): string | null {
    const { base, far, calm } = axis;
    const half = `a${k}${far < base ? '-' : '+'}`;
    const sure = [half, `A${k}-`, `A${k}+`].find((part) => this.known.has(part));
    if (sure) return sure;
    if (calm < STILL.seconds) return null;
    const back = Math.abs(value - far) > BACK;
    if (!back && calm < PATIENCE) return null;
    const rest = back ? value : base;
    if (isIdlePad(rest)) {
      const way = wayOf(far);
      if (way !== null) return `h${k}${WAYS[way >> 1]}`;
      axis.base = axis.far = value; // it has only told that nobody touches it
      return null;
    }
    if (this.turns && Math.abs(rest) > AT_END) return null;
    return `${Math.abs(rest) > AT_END ? 'A' : 'a'}${k}${far < rest ? '-' : '+'}`;
  }
}

const track = (at: number): Track => ({ base: at, far: at, last: at, calm: 0, stepped: true, left: false });
