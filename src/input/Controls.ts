/**
 * What the player has set on the controls screen: which key or button does what, and how sensitive everything is. It is kept in the
 * browser, as far as that allows it. Only what differs from the defaults is saved, so whatever is added to them later is there at once.
 */
import { canShare, DEFAULT_KEYS, DEFAULT_PAD, DIALS, type Action, type Bindings, type DialName } from '../config/controls';
import { Emitter } from '../core/events';
import { clamp } from '../core/math';
import { leadOf } from './parts';

/** 'keys', 'pad' for every gamepad whose buttons the browser knows, or the name of one steering wheel or other device. */
export type Board = string;

/** What can be known about a wheel or an unusual device only from the player, or from trying it out. */
export interface DeviceSettings {
  kind: 'pad' | 'wheel';
  /** How far a steering wheel turns from one end to the other, degrees: as the player has set it, and as the assistant has found out. */
  rotation: number;
  measured: number;
  /** Which way the motor of a wheel pushes that can push back: 1, or -1 for the other way round. The game has tried it out (WheelForce.ts). */
  motor: 1 | -1;
  /** In which of its ways the program for the motor has to push this wheel (windows/wheel/wheel.c). Without this number the motor has never been seen to move the wheel. */
  pushed: number;
  /** What a part reads when it is let go and when it is all the way there, if that is not what its name says. */
  ends: Record<string, [rest: number, full: number]>;
  /** Which part does what, as the assistant has found out. To the player these are the defaults of the device. */
  found: Partial<Bindings>;
}

interface Saved {
  format: 1;
  boards: Record<Board, Partial<Bindings>>;
  dials: Partial<Record<DialName, number>>;
  devices: Record<Board, Partial<DeviceSettings>>;
}

export interface Storage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

const PLACE = 'pch.controls';
/** This key always opens and closes the menu, so that nobody can lock themselves out. */
export const MENU_KEY = 'Escape';
/** Keys for one action, at most. */
export const SLOTS = 2;
const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
const NONE = Object.fromEntries(ACTIONS.map((a) => [a, []])) as unknown as Bindings;

/** Pressing the one is pressing the other, or begins it. */
const meets = (code: string, other: string): boolean => code === other || leadOf(code) === other || leadOf(other) === code;

/**
 * Lays what somebody has chosen, `own`, over what is there at first. A key that two actions would have, and that could be meant for both at the same
 * moment, stays with the chosen one. This matters when a later version of the game gives to something new what the player has given away long ago.
 */
export function laidOver(first: Readonly<Partial<Bindings>>, own: Readonly<Partial<Bindings>>): Bindings {
  const all = { ...NONE };
  for (const chosen of [true, false]) {
    for (const a of ACTIONS) {
      if (a in own !== chosen) continue;
      all[a] = (own[a] ?? first[a] ?? []).filter((code) => !ACTIONS.some((b) => all[b].some((c) => meets(c, code)) && !canShare(a, b) && a !== b));
    }
  }
  return all;
}

export class Controls {
  /** Something has been changed: a board, or null for the dials and what is known about devices. */
  readonly events = new Emitter<{ change: Board | null }>();
  private readonly defaults = new Map<Board, Bindings>([['keys', DEFAULT_KEYS], ['pad', DEFAULT_PAD]]);
  private saved: Saved = { format: 1, boards: {}, dials: {}, devices: {} };
  private readonly made = new Map<Board, Bindings>();
  /** The browser refuses to keep the settings: they are gone when the page is closed. */
  fleeting: boolean;

  /** `storage` is where the settings are kept. Without it they last until the page is closed. */
  constructor(private readonly storage: Storage | null = browserStorage()) {
    try {
      this.saved = readSaved(JSON.parse(this.storage?.getItem(PLACE) ?? 'null'));
    } catch { /* nothing there, or nothing that can be read */ }
    this.fleeting = !this.storage;
  }

  /** Says what a device does before the player has changed anything. */
  introduce(board: Board, bindings: Readonly<Partial<Bindings>>): void {
    this.defaults.set(board, { ...NONE, ...bindings });
    this.made.delete(board);
    this.events.emit('change', board);
  }

  /** Which key or button does what on this board. */
  of(board: Board): Readonly<Bindings> {
    let all = this.made.get(board);
    if (!all) this.made.set(board, (all = laidOver(this.defaults.get(board) ?? NONE, this.saved.boards[board] ?? {})));
    return all;
  }

  /**
   * Gives an action a key. `slot` 0 is the one that is shown first. Another action that had this key, and could be meant at the same moment,
   * loses it: those are returned. A null `code` takes the key away.
   */
  bind(board: Board, action: Action, slot: number, code: string | null): Action[] {
    const all = this.of(board);
    if (board === 'keys' && (code === MENU_KEY || (action === 'pause' && slot === 0))) return [];
    const next: Partial<Bindings> = {};
    const own = [...all[action]];
    const before = own[slot];
    if (code !== null) {
      const twin = own.indexOf(code);
      if (twin >= 0 && twin !== slot) { // it is in the other slot already: the two change places
        if (before === undefined) return [];
        own[twin] = before;
      }
      own[Math.min(slot, own.length)] = code;
    } else own.splice(slot, 1);
    next[action] = own.slice(0, SLOTS);
    const robbed = code === null ? [] : ACTIONS.filter((a) => a !== action && all[a].some((c) => meets(c, code)) && !canShare(a, action));
    for (const a of robbed) next[a] = all[a].filter((c) => !meets(c, code!));
    this.write(board, { ...all, ...next });
    return robbed;
  }

  /** Everything on this board as it was at first, or one action of it. What others have been given of its keys goes back to it. */
  reset(board: Board, action?: Action): void {
    if (!action) {
      delete this.saved.boards[board];
      this.changed(board);
      return;
    }
    const start = (this.defaults.get(board) ?? NONE)[action];
    const all = { ...this.of(board) };
    for (const a of ACTIONS) if (a !== action && !canShare(a, action)) all[a] = all[a].filter((c) => !start.some((own) => meets(own, c)));
    this.write(board, { ...all, [action]: start });
  }

  /** What is on this board as long as the player has not changed anything. */
  first(board: Board): Readonly<Bindings> {
    return this.defaults.get(board) ?? NONE;
  }

  /** Puts back what `of` has given at an earlier time. */
  restore(board: Board, all: Readonly<Bindings>): void {
    this.write(board, { ...all });
  }

  /** Whether the player has changed anything on it. */
  isChanged(board: Board): boolean {
    return Object.keys(this.saved.boards[board] ?? {}).length > 0;
  }

  dial(name: DialName): number {
    return this.saved.dials[name] ?? startOf(name);
  }

  /** Where a dial is before the player has turned it. */
  start(name: DialName): number {
    return startOf(name);
  }

  turn(name: DialName, value: number): void {
    const { least, most } = DIALS[name];
    if (!Number.isFinite(value)) return;
    const next = clamp(value, least, most);
    if (next === startOf(name)) delete this.saved.dials[name];
    else this.saved.dials[name] = next;
    this.changed(null);
  }

  /** What the player has said about a device, or trying it out has shown. */
  device(board: Board): Partial<DeviceSettings> {
    return this.saved.devices[board] ?? {};
  }

  setDevice(board: Board, settings: Partial<DeviceSettings> | null): void {
    if (settings) this.saved.devices[board] = { ...this.saved.devices[board], ...settings };
    else delete this.saved.devices[board];
    this.changed(null);
  }

  private write(board: Board, all: Bindings): void {
    const start = this.defaults.get(board) ?? NONE;
    this.saved.boards[board] = Object.fromEntries(ACTIONS.filter((a) => all[a].join() !== start[a].join()).map((a) => [a, all[a]]));
    this.changed(board);
  }

  private changed(board: Board | null): void {
    if (board !== null) this.made.delete(board);
    try {
      this.storage?.setItem(PLACE, JSON.stringify(this.saved));
    } catch { // private window or sandboxed frame: the settings last until the page is reloaded
      this.fleeting = true;
    }
    this.events.emit('change', board);
  }
}

/** Whether the system asks for less motion. It can change its mind while the game runs. */
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
/** Where a dial is before the player has turned it. Whoever wants less motion sits in a driver's seat where the head keeps still. */
const startOf = (name: DialName): number => (name === 'headMovement' && calm?.matches ? 0 : DIALS[name].start);

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Takes over what makes sense of whatever has been saved, perhaps by an older version. */
function readSaved(from: unknown): Saved {
  const out: Saved = { format: 1, boards: {}, dials: {}, devices: {} };
  if (!isRecord(from) || from.format !== 1) return out;
  for (const [board, list] of Object.entries(isRecord(from.boards) ? from.boards : {})) {
    if (!isRecord(list)) continue;
    out.boards[board] = readBindings(list);
    const menu = out.boards[board].pause;
    if (board === 'keys' && menu) out.boards[board].pause = [MENU_KEY, ...menu.filter((c) => c !== MENU_KEY)].slice(0, SLOTS);
  }
  for (const [name, value] of Object.entries(isRecord(from.dials) ? from.dials : {})) {
    const known = DIALS[name as DialName];
    if (known && typeof value === 'number' && Number.isFinite(value)) out.dials[name as DialName] = clamp(value, known.least, known.most);
  }
  for (const [board, d] of Object.entries(isRecord(from.devices) ? from.devices : {})) {
    if (!isRecord(d)) continue;
    const device: Partial<DeviceSettings> = {};
    if (d.kind === 'pad' || d.kind === 'wheel') device.kind = d.kind;
    // before version 1.2.5 only the direction was kept, and a hand on the wheel could be taken for the motor: then it is tried out anew
    if ((d.motor === 1 || d.motor === -1) && typeof d.pushed === 'number' && [0, 1, 2].includes(d.pushed)) Object.assign(device, { motor: d.motor, pushed: d.pushed });
    for (const name of ['rotation', 'measured'] as const) {
      const degrees = d[name];
      if (typeof degrees === 'number' && degrees >= 90 && degrees <= 2880) device[name] = degrees;
    }
    if (isRecord(d.ends)) {
      device.ends = Object.fromEntries(Object.entries(d.ends).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n)))) as DeviceSettings['ends'];
    }
    if (isRecord(d.found)) device.found = readBindings(d.found);
    out.devices[board] = device;
  }
  return out;
}

const readBindings = (list: Record<string, unknown>): Partial<Bindings> =>
  Object.fromEntries(ACTIONS.filter((a) => isCodes(list[a])).map((a) => [a, (list[a] as string[]).slice(0, SLOTS)]));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCodes = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === 'string' && c.length < 40);
