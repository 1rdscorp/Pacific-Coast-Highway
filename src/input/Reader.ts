/**
 * Reads one gamepad or wheel, and does not believe everything. Browsers say 0 for an axis until the device has told where it is, which many
 * only do when something moves: a pedal then looks half pressed. A pedal that is not plugged in can read "all the way down" for ever. So a pedal
 * that is all the way down from the beginning counts for nothing until it has moved. And some makers' programs can turn the pedals round, all of them
 * at once.
 */
import { clamp } from '../core/math';
import { isButton, isIdlePad, isWay, isWhole, numberOf, reach, read, type Ends, type PadReadings } from './parts';
import { PedalStop } from './PedalStop';

/** A pedal is let go when it is this near its place of rest, as a share of its way, and all the way down when it is this near the other end. */
const NEAR = 0.15;
/** It has moved when it is this far from where it was first seen. A sensor that only trembles does not get there. */
const MOVED = 0.05;
/** One of several that were down has been lifted when it is this far up. */
const LIFTED = 0.5;
/**
 * Seconds for which all pedals have to lie at one end together until that is where they rest. Nobody holds all of them down for as long as `long`
 * without moving any. `short` is enough if one of them has been lifted and has come back.
 */
const REST = { short: 1, long: 5 };
/** A button that has been seen this far down, and no further, is a trigger that knows how far it is pulled. */
const PART_WAY = [0.03, 0.97] as const;

export class Reader {
  /** As of now. The browser may hand out the same object every time and change what is in it. */
  now: PadReadings = { axes: [], buttons: [] };
  /** Axes that have told where they are, and those that are direction pads. */
  private readonly awake = new Set<number>();
  private readonly pads = new Set<number>();
  /** Where each pedal was when it was first seen, or when the browser began to listen again; and those that are believed. */
  private readonly first = new Map<string, number>();
  private readonly ready = new Set<string>();
  /** The browser has not always listened: what it says may be long over. */
  private old = false;
  /**
   * Which way round the pedals work. 'assumed': as their names say, but they have not been seen let go together yet. If they are all down before that,
   * it is 'unclear': either there are two feet on them, or they are turned round. Until that is known the gas counts for nothing. The brake does count,
   * because nobody may press it in vain.
   */
  private round: 'assumed' | 'usual' | 'turned' | 'unclear' = 'assumed';
  /** The end at which all of them lie, and for how many seconds. Whether one has been lifted since it became unclear. */
  private end: 'up' | 'down' | null = null;
  private lain = 0;
  private lifted = false;
  /** The parts that give gas, and how far they really go. */
  private gas: readonly string[] = [];
  private readonly stops = new Map<string, PedalStop>();
  /** Buttons that have been seen part of the way down. */
  private readonly graded = new Set<number>();

  /** Once per frame, with what the browser tells. `parts` are those that somebody wants to use, and `gas` those of them that give gas. */
  update(dt: number, pad: PadReadings, parts: Iterable<string>, ends: Ends, gas: readonly string[] = []): void {
    this.now = pad;
    this.gas = gas;
    const told = this.awake.size > 0;
    const moved = new Set<number>(); // axes that say something only after others have
    pad.axes.forEach((v, k) => {
      if (told && v !== 0 && !this.awake.has(k)) moved.add(k);
      if (v !== 0) this.awake.add(k);
      if (isIdlePad(v)) this.pads.add(k);
    });
    pad.buttons.forEach(({ value }, k) => { if (value > PART_WAY[0] && value < PART_WAY[1]) this.graded.add(k); });
    const pedals = [...parts].filter((part) => isWhole(part) && this.awake.has(numberOf(part)));
    for (const part of pedals) {
      if (this.first.has(part)) continue;
      this.first.set(part, read(pad, part, ends));
      if (moved.has(numberOf(part)) || (!this.old && read(pad, part, ends) < 1 - NEAR)) this.ready.add(part);
    }
    this.judge(dt, pedals.filter((part) => !(part in ends))); // what the player has shown to the game is right in any case
    for (const part of pedals) {
      if (this.way(part, ends) < NEAR || Math.abs(read(pad, part, ends) - this.first.get(part)!) > MOVED) this.ready.add(part);
    }
    // a trigger goes all the way, unless the player has shown that it does not
    for (const part of gas) if ((isWhole(part) || part in ends) && this.isBelieved(part, ends)) this.stopOf(part).update(dt, this.way(part, ends));
  }

  /** Finds out which way round these pedals work, from where they lie together. One alone says nothing about that: there may be a foot on it. */
  private judge(dt: number, pedals: readonly string[]): void {
    if (pedals.length < 2) return;
    const ways = pedals.map((part) => read(this.now, part));
    const end = ways.every((way) => way < NEAR) ? 'up' : ways.every((way) => way > 1 - NEAR) ? 'down' : null;
    this.lain = end && end === this.end ? this.lain + dt : 0;
    this.end = end;
    this.lifted ||= ways.some((way) => way < LIFTED);
    const { round, lain } = this;
    const still = !pedals.some((part) => this.ready.has(part)); // none has moved since it was first seen
    if (end === 'up' && (round !== 'turned' || lain > REST.long)) this.round = 'usual';
    else if (end === 'down' && round === 'assumed') [this.round, this.lifted] = ['unclear', false];
    else if (end === 'down' && round === 'unclear' && ((this.lifted && lain > REST.short) || (still && lain > REST.long))) this.round = 'turned';
    if (this.round !== round) this.stops.clear();
  }

  private isBelieved(part: string, ends: Ends): boolean {
    if (!isWhole(part)) return true;
    return this.ready.has(part) && !(this.round === 'unclear' && this.gas.includes(part) && !(part in ends));
  }

  private stopOf(part: string): PedalStop {
    let stop = this.stops.get(part);
    if (!stop) this.stops.set(part, (stop = new PedalStop()));
    return stop;
  }

  /** How far a part is pressed by what the device tells, 0 to 1, or more if it goes further than the player has shown. */
  private way(part: string, ends: Ends): number {
    const way = reach(this.now, part, ends);
    return this.round === 'turned' && isWhole(part) && !(part in ends) ? 1 - way : way;
  }

  /** How far a part is pressed or moved, 0 to 1. */
  read(part: string, ends: Ends): number {
    return this.isBelieved(part, ends) ? clamp(this.way(part, ends) / (this.stops.get(part)?.end ?? 1), 0, 1) || 0 : 0; // never minus nought
  }

  /** Nobody has listened for a while. Every pedal has to be seen let go or moving again. */
  forget(): void {
    this.ready.clear();
    this.first.clear();
    this.old = true;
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
