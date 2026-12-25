/**
 * Reads one gamepad or wheel, and does not believe everything. Browsers say 0 for an axis until the device has told where it is, which many
 * only do when something moves: a pedal then looks half pressed. A pedal that is not plugged in can read "all the way down" for ever. So a pedal
 * counts for nothing until it has been seen let go once. And some makers' programs can turn the pedals round.
 */
import { isButton, isIdlePad, isWay, isWhole, numberOf, read, type Ends, type PadReadings } from './parts';

/** A pedal is let go when it is this near its place of rest, as a share of its way. */
const LET_GO = 0.15;
/** One that lies at the other end from its first reading on, and does not move for so many seconds, works the other way round. */
const TURNED = { from: 0.85, seconds: 1.5 };
/** A button that has been seen this far down, and no further, is a trigger that knows how far it is pulled. */
const PART_WAY = [0.03, 0.97] as const;

export class Reader {
  /** As of now. The browser may hand out the same object every time and change what is in it. */
  now: PadReadings = { axes: [], buttons: [] };
  /** Axes that have told where they are, and those that are direction pads. */
  private readonly awake = new Set<number>();
  private readonly pads = new Set<number>();
  /** Pedals that have been seen let go, those that work the other way round, and for how long others have been at the wrong end, seconds. */
  private readonly ready = new Set<string>();
  private readonly turned = new Set<string>();
  private readonly wrong = new Map<string, number>();
  /** Buttons that have been seen part of the way down. */
  private readonly graded = new Set<number>();

  /** Once per frame, with what the browser tells. `parts` are those that somebody wants to use. */
  update(dt: number, pad: PadReadings, parts: Iterable<string>, ends: Ends): void {
    this.now = pad;
    pad.axes.forEach((v, k) => {
      if (v !== 0) this.awake.add(k);
      if (isIdlePad(v)) this.pads.add(k);
    });
    pad.buttons.forEach(({ value }, k) => { if (value > PART_WAY[0] && value < PART_WAY[1]) this.graded.add(k); });
    for (const part of parts) if (isWhole(part) && this.awake.has(numberOf(part)) && !this.ready.has(part)) this.wake(dt, part, ends);
  }

  private wake(dt: number, part: string, ends: Ends): void {
    const way = this.way(part, ends);
    if (way < LET_GO) this.ready.add(part);
    // what the player has shown to the game is right in any case
    if (part in ends || this.turned.has(part)) return;
    const seconds = this.wrong.get(part) ?? 0;
    this.wrong.set(part, way > TURNED.from ? seconds + dt : -Infinity); // once it has moved it was only held down
    if (seconds < TURNED.seconds) return;
    this.turned.add(part);
    this.ready.add(part);
  }

  private way(part: string, ends: Ends): number {
    const way = read(this.now, part, ends);
    return this.turned.has(part) ? 1 - way : way;
  }

  /** How far a part is pressed or moved, 0 to 1. */
  read(part: string, ends: Ends): number {
    return isWhole(part) && !this.ready.has(part) ? 0 : this.way(part, ends);
  }

  /** Nobody has listened for a while. Every pedal has to be seen let go again. */
  forget(): void {
    this.ready.clear();
    for (const part of this.wrong.keys()) this.wrong.set(part, -Infinity);
  }

  /** It has told where this part is. */
  knows(part: string): boolean {
    return isButton(part) || this.awake.has(numberOf(part));
  }

  /** The part is only down or up, like a key: a button that is no trigger, or a direction pad. */
  isPlain(part: string): boolean {
    return isButton(part) ? !this.graded.has(numberOf(part)) : isWay(part);
  }

  /** What can be pressed on it: its buttons, its direction pads, and those of its axes that are `known` for what they are, such as a pedal, "A2-". */
  parts(known: Iterable<string>): Set<string> {
    const axes = [...known].filter((part) => !isButton(part));
    const pads = [...this.pads].flatMap((k) => ['u', 'r', 'd', 'l'].map((way) => `h${k}${way}`));
    return new Set([...this.now.buttons.keys()].map((k) => `b${k}`).concat(axes, pads));
  }
}
