/**
 * Gamepads, steering wheels and pedals that are not there, with the bad habits of real ones: they tremble, count in coarse steps, do not
 * get to the ends of their way, and say 0 until they are first moved. And a player who moves them at a human pace.
 */
import { random } from '../../src/core/math';
import type { Storage } from '../../src/input/Controls';

/** Browsers whose names decide how the axes are numbered. */
export const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36';
export const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36';
export const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

export interface Pretended { readonly pad: Gamepad; readonly plugged: boolean }

/** Stands in for the browser's storage. */
export function shelf(content: string | null = null): Storage & { content: string | null } {
  return { content, getItem() { return this.content; }, setItem(_key: string, value: string) { this.content = value; }, removeItem() { this.content = null; } };
}

/** An Xbox-style gamepad that rests a little off the middle and trembles in the hand. */
export class FakePad implements Pretended {
  plugged = true;
  x = 0;
  y = 0;
  rightX = 0;
  rightY = 0;
  readonly buttons = Array.from({ length: 17 }, () => 0);
  shaken: ({ type: string } & Record<string, unknown> | null)[] = [];
  effects = ['dual-rumble'];
  private readonly rnd: () => number;

  constructor(readonly index = 0, private readonly how: { rests?: [number, number]; trembles?: number; end?: number; id?: string } = {}) {
    this.rnd = random(index + 5);
  }

  get pad(): Gamepad {
    const { rests = [0, 0], trembles = 0, end = 1, id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)' } = this.how;
    const read = (v: number, rest = 0) => Math.max(-end, Math.min(end, v + rest * (1 - Math.abs(v)) + (this.rnd() * 2 - 1) * trembles));
    const { shaken, effects } = this;
    return {
      id, index: this.index, connected: this.plugged, mapping: 'standard', timestamp: 0, hapticActuators: [],
      axes: [read(this.x, rests[0]), read(this.y, rests[1]), read(this.rightX), read(this.rightY)],
      buttons: this.buttons.map((value) => ({ value, pressed: value > 0.12, touched: value > 0 })),
      vibrationActuator: {
        effects, playEffect: (type: string, how: object) => { shaken.push({ type, ...how }); return Promise.resolve('complete'); }, reset: () => { shaken.push(null); return Promise.resolve('complete'); },
      },
    } as unknown as Gamepad;
  }
}

type Way = readonly [axis: number, rest: number, full: number];
export interface WheelHabits {
  id?: string;
  mapping?: string;
  index?: number;
  /** Degrees from one end to the other, and which way round it counts. */
  rotation?: number;
  steers?: number | null;
  inverted?: boolean;
  /** Where the middle reads as something else. */
  offset?: number;
  gas?: Way | null;
  brake?: Way | null;
  /** Both pedals on one axis: throttle one way, brake the other. */
  combined?: readonly [axis: number, throttle: number, brake: number];
  /** Axes that always read the same, such as a clutch that is not there. */
  stuck?: Readonly<Record<number, number>>;
  /** A direction pad: its axis, and what it reads when nobody touches it. */
  hat?: readonly [axis: number, idle: number];
  axes?: number;
  buttons?: number;
  trembles?: number;
  /** Bits of the pedals and of the wheel. */
  bits?: readonly [pedals: number, wheel: number];
  /** What it says until it is first moved, or 'mask': Chrome on Linux says 0 for each axis until that has been near its middle once. */
  asleep?: number | 'mask';
  /** An axis that never lies still. */
  restless?: number;
}

export class FakeWheel implements Pretended {
  plugged = true;
  /** Degrees to the right. */
  angle = 0;
  gas = 0;
  brake = 0;
  hatAt: number | null = null;
  readonly down = new Set<number>();
  private touched = false;
  private readonly seen = new Set<number>();
  private readonly rnd: () => number;

  constructor(readonly how: WheelHabits = {}) {
    this.rnd = random((how.index ?? 0) + 11);
  }

  /** What the device itself reports. */
  private report(): number[] {
    const { rotation = 900, steers = 0, inverted = false, offset = 0, gas = [2, 1, -1], brake = [5, 1, -1], combined, stuck = {}, hat, axes = 10, trembles = 0, bits = [8, 16], restless } = this.how;
    const out = Array.from({ length: axes }, () => 0);
    const step = (v: number, b: number) => { const most = 2 ** b - 1; return (Math.round((Math.max(-1, Math.min(1, v)) * 0.5 + 0.5) * most) / most) * 2 - 1; };
    const shaky = (v: number) => v + (this.rnd() * 2 - 1) * trembles;
    const pedal = ([axis, rest, full]: Way, at: number) => { out[axis] = step(shaky(rest + (full - rest) * at), bits[0]); };
    if (steers !== null) out[steers] = step(shaky((inverted ? -1 : 1) * (this.angle / (rotation / 2)) + offset), bits[1]);
    if (combined) out[combined[0]] = step(shaky(this.gas * combined[1] + this.brake * combined[2]), bits[0]);
    else {
      if (gas) pedal(gas, this.gas);
      if (brake) pedal(brake, this.brake);
    }
    for (const [axis, value] of Object.entries(stuck)) out[Number(axis)] = value;
    if (hat) out[hat[0]] = this.hatAt === null ? hat[1] : -1 + (2 * this.hatAt) / 7;
    if (restless !== undefined) out[restless] = this.rnd() * 2 - 1;
    return out;
  }

  get pad(): Gamepad {
    const { id = 'Some Wheel (Vendor: abcd Product: 1234)', mapping = '', index = 0, buttons = 24, asleep } = this.how;
    let axes = this.report();
    this.touched ||= !!this.angle || !!this.gas || !!this.brake || this.down.size > 0 || this.hatAt !== null;
    if (asleep === 'mask') axes = axes.map((v, k) => { if (Math.abs(v) < 0.1) this.seen.add(k); return this.seen.has(k) ? v : 0; });
    else if (asleep !== undefined && !this.touched) axes = axes.map(() => asleep);
    return {
      id, index, mapping, connected: this.plugged, timestamp: 0, axes, buttons: Array.from({ length: buttons }, (_, k) => ({ value: this.down.has(k) ? 1 : 0, pressed: this.down.has(k), touched: this.down.has(k) })),
    } as unknown as Gamepad;
  }
}

/** Moves things from where they are to where they shall be in so many seconds, and calls `frame` sixty times a second meanwhile. */
export function act<T extends object>(thing: T, to: Partial<Record<keyof T, number>>, seconds: number, frame: (dt: number) => void, fps = 60): void {
  const from = Object.fromEntries(Object.keys(to).map((k) => [k, thing[k as keyof T]])) as Record<string, number>;
  const frames = Math.max(1, Math.round(seconds * fps));
  for (let f = 1; f <= frames; f++) {
    for (const [k, v] of Object.entries(to)) (thing as Record<string, number>)[k] = from[k]! + ((v as number) - from[k]!) * (f / frames);
    frame(1 / fps);
  }
}
