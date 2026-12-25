/** The gamepads, steering wheels and pedals that are plugged in, as far as the browser tells, and what the game knows about each of them. */
import type { Action, Bindings } from '../config/controls';
import { AS_GAMEPAD, padActions, USUAL_ROTATION, WHEELS, type Axes, type KnownWheel } from '../config/wheels';
import { Emitter } from '../core/events';
import type { Board, Controls } from './Controls';
import { makeOf, nameOf, numbering, soundsLikeWheel } from './identity';
import { Listening } from './Listening';
import type { PadReadings } from './parts';
import { Reader } from './Reader';

export interface Device {
  /** Under this name its buttons are kept: 'pad' for every gamepad whose buttons the browser knows, otherwise the same as `id`. */
  board: Board;
  /** Under this name is kept what is known about the thing itself: maker and model, such as "046d-c24f", or whatever the browser calls it. */
  id: string;
  /** Pedals that have a plug of their own count as a wheel. */
  kind: 'pad' | 'wheel';
  /** For the player: "Gamepad", "Logitech G29". */
  name: string;
  /** Its place in the browser's list. */
  index: number;
  /** False: nobody knows which part of it does what. The player has to show it to the game first: see WheelSetup. */
  ready: boolean;
  /** What the player should know about it. */
  note: string | null;
}

/** A device that is plugged in. */
interface Plugged { device: Device; reader: Reader; pad: Gamepad }

/** A part counts as pressed from here on, and as let go again below the second number. */
const PRESSED = 0.5;
const RELEASED = 0.35;
const NO_ENDS = {};
/** Of every gamepad whose buttons the browser knows. */
const STICKS = ['a0-', 'a0+', 'a1-', 'a1+', 'a2-', 'a2+', 'a3-', 'a3+'];
const STEERING = { left: ['a0-'], right: ['a0+'] };
const PAD_NAMES = ['Pad up', 'Pad right', 'Pad down', 'Pad left'];
const PART_NAMES = [['left', 'Wheel left'], ['right', 'Wheel right'], ['throttle', 'Throttle'], ['brake', 'Brake']] as const;
/** Chrome on Linux does not pass on small movements around the middle of an axis, except with wheels that Linux itself has a driver for: these. */
const COARSE = 'Chrome on Linux does not see small movements of this wheel. Firefox does.';
const FINE = ['c24f', 'c262', 'c26e', 'c294', 'c295', 'c298', 'c299', 'c29a', 'c29b', 'ca03'].map((product) => `046d-${product}`);

export class Devices {
  /**
   * `change`: something was plugged in or pulled out, or is known as something else than before. `found` and `lost`: this one was. `down`: a part has
   * just been pressed or moved half way.
   */
  readonly events = new Emitter<{ change: null; found: Device; lost: Device; down: { device: Device; part: string } }>();
  list: readonly Device[] = [];
  /** The first device on each board: all gamepads share theirs. */
  boards: readonly Device[] = [];
  /** The one of which a part was pressed last. */
  latest: Device | null = null;
  /** False where the browser does not let this page see gamepads. */
  readonly allowed: boolean;
  /** Whatever is pressed is meant for somebody else, because the window is not in front: `down` keeps quiet. */
  ignored = false;
  private plugged: Plugged[] = [];
  /** The settings have changed, and with them perhaps what the devices are. */
  private changed = false;
  /** What each board was said to do at first, and every part on it that does something. */
  private readonly introduced = new Map<Board, string>();
  private readonly bound = new Map<Board, readonly string[]>();
  /** Parts that were down in the last frame, as "index part". */
  private held = new Set<string>();
  private listener: { kind: Device['kind']; heard(device: Device, part: string): void; to: Map<number, Listening> } | null = null;
  private readonly numbers: ReturnType<typeof numbering>;

  constructor(private readonly controls: Controls, private readonly look: () => readonly (Gamepad | null)[] = browserPads, private readonly browser = browserName()) {
    this.allowed = look !== browserPads || browserAllows();
    this.numbers = numbering(browser);
    controls.events.on('change', () => { this.changed = true; });
    // while the page is hidden the browser does not listen, and a pedal that was let go meanwhile still reads as before
    globalThis.document?.addEventListener('visibilitychange', () => { for (const { reader } of this.plugged) reader.forget(); });
  }

  /** Call at the start of every frame. */
  poll(dt = 1 / 60): void {
    const pads = [...this.look()].filter((p): p is Gamepad => !!p?.connected);
    const [before, stay] = [this.plugged, new Map(this.plugged.map((p) => [p.pad.index, p]))];
    this.plugged = pads.map((pad) => {
      const same = stay.get(pad.index);
      if (same?.pad.id === pad.id) return Object.assign(same, { pad });
      return { device: this.know(pad), reader: new Reader(), pad };
    });
    const lost = before.filter((p) => !this.plugged.includes(p));
    const found = this.plugged.filter((p) => !before.includes(p));
    if (this.changed || lost.length || found.length) this.renew();
    for (const { device, reader, pad } of this.plugged) reader.update(dt, pad, this.parts(device.board), this.controls.device(device.id).ends ?? NO_ENDS);
    for (const { device } of lost) this.events.emit('lost', device);
    for (const { device } of found) this.events.emit('found', device);
    this.hear(dt);
    this.press();
  }

  /** Looks at every device again. By itself this happens at the next `poll` after the settings have changed. */
  renew(): void {
    this.changed = false;
    const say = (list: readonly Device[]) => JSON.stringify(list);
    const before = say(this.list);
    for (const p of this.plugged) p.device = this.know(p.pad);
    this.list = this.plugged.map((p) => p.device);
    this.boards = this.list.filter((d, i) => this.list.findIndex((q) => q.board === d.board) === i);
    this.bound.clear();
    this.latest = this.list.find((d) => d.index === this.latest?.index) ?? null;
    this.changed = false; // introducing a board is a change as well, but not a new one
    if (say(this.list) !== before) this.events.emit('change', null);
  }

  private know(pad: Gamepad): Device {
    const { index } = pad;
    const id = makeOf(pad.id) ?? (pad.id || 'unknown');
    const known = WHEELS[id];
    const { kind: said, found } = this.controls.device(id);
    const kind = said ?? (known || soundsLikeWheel(pad.id) ? 'wheel' : 'pad');
    const standard = pad.mapping === 'standard';
    if (kind === 'pad' && standard) return { board: 'pad', id, kind, name: 'Gamepad', index, ready: true, note: null };
    const axes = known && this.numbers !== 'other' ? known[this.numbers] : undefined;
    this.introduce(id, { ...(standard && !axes ? { ...AS_GAMEPAD, ...known?.does } : layout(known, axes, this.numbers)), ...found });
    const both = (a: Action, b: Action) => [a, b].every((q) => this.controls.of(id)[q].length > 0);
    const ready = !!axes || Object.keys(found ?? {}).length > 0 || both('throttle', 'brake') || (!known && both('left', 'right'));
    const coarse = kind === 'wheel' && this.numbers === 'linux' && /Chrome\//.test(this.browser) && !FINE.includes(id);
    return { board: id, id, kind, name: known?.name ?? nameOf(pad.id), index, ready, note: known?.note ?? (coarse ? COARSE : null) };
  }

  private introduce(board: Board, bindings: Partial<Bindings>): void {
    const text = JSON.stringify(bindings);
    if (this.introduced.get(board) === text) return;
    this.introduced.set(board, text);
    this.controls.introduce(board, bindings);
  }

  /** The player says what a thing is: some wheels look like gamepads to the browser. */
  declare(device: Device, kind: Device['kind']): void {
    this.controls.setDevice(device.id, { kind });
  }

  /** What is written on a part, or what it is there for. Null if the game does not know: then "Button 5" has to do. */
  partName(board: Board, part: string): string | null {
    if (board === 'pad' || board === 'keys') return null;
    const known = WHEELS[board];
    const way = this.numbers === 'other' ? -1 : known?.[this.numbers]?.pad?.indexOf(part) ?? -1;
    const bound = this.controls.of(board);
    return known?.names?.[part] ?? PAD_NAMES[way] ?? PART_NAMES.find(([a]) => bound[a].includes(part))?.[1] ?? null;
  }

  /** How far a steering wheel turns from one end to the other, degrees. */
  rotation(board: Board): number {
    return this.controls.device(board).rotation ?? WHEELS[board]?.rotation ?? USUAL_ROTATION;
  }

  /** How far a part is pressed or moved on any device with this board, 0 to 1. */
  read(board: Board, part: string): number {
    let most = 0;
    for (const { device, reader } of this.plugged) if (device.board === board) most = Math.max(most, reader.read(part, this.controls.device(device.id).ends ?? NO_ENDS));
    return most;
  }

  /** The part is only down or up on all of them, like a key. */
  isPlain(board: Board, part: string): boolean {
    return this.plugged.every(({ device, reader }) => device.board !== board || reader.isPlain(part));
  }

  /** At least one of them has told where this part is. */
  knows(board: Board, part: string): boolean {
    return this.plugged.some(({ device, reader }) => device.board === board && reader.knows(part));
  }

  /** What a device reports, for drawings that follow it. */
  raw(device: Device): PadReadings | null {
    return this.gamepad(device);
  }

  /** The browser's own object, for what it can do besides being read. */
  gamepad(device: Device): Gamepad | null {
    return this.plugged.find((p) => p.device.index === device.index)?.pad ?? null;
  }

  /** Every part on this board that does something. */
  parts(board: Board): readonly string[] {
    let all = this.bound.get(board);
    if (!all) this.bound.set(board, (all = [...new Set(Object.values(this.controls.of(board)).flat())]));
    return all;
  }

  private press(): void {
    const before = this.held;
    this.held = new Set();
    for (const { device, reader } of this.plugged) {
      const ends = this.controls.device(device.id).ends ?? NO_ENDS;
      for (const part of reader.parts(device.board === 'pad' ? STICKS : this.parts(device.board))) {
        const name = `${device.index} ${part}`;
        if (reader.read(part, ends) <= (before.has(name) ? RELEASED : PRESSED)) continue;
        this.held.add(name);
        if (before.has(name) || this.isTwin(device, part, before)) continue;
        this.latest = device;
        if (!this.ignored) this.events.emit('down', { device, part });
      }
    }
  }

  /** Some wheels are in the browser's list twice. What is down on one of the two already has not been pressed again when the other says so as well. */
  private isTwin({ board, index }: Device, part: string, before: ReadonlySet<string>): boolean {
    if (board === 'pad') return false; // these are different ones, even if they share their board
    return this.plugged.some(({ device: d }) => d.board === board && d.index !== index && [before, this.held].some((parts) => parts.has(`${d.index} ${part}`)));
  }

  /**
   * Calls `heard` with the next part that is pressed or moved on a device of this kind. Returns how to stop waiting for it. What is held at first
   * does not count until it has been let go.
   */
  listen(kind: Device['kind'], heard: (device: Device, part: string) => void): () => void {
    const listener = { kind, heard, to: new Map(this.plugged.map(({ device, pad }) => [device.index, new Listening(pad, new Set(this.surely(device)), device.board === 'pad')])) };
    this.listener = listener;
    return () => { if (this.listener === listener) this.listener = null; };
  }

  /** Parts of which it is known what they are, whatever the player has given them to do. */
  private surely(device: Device): string[] {
    if (device.board === 'pad') return STICKS;
    const known = WHEELS[device.id];
    const axes = this.numbers === 'other' ? undefined : known?.[this.numbers];
    return axes ? [...STEERING.left, ...STEERING.right, axes.throttle, axes.brake].filter((part) => part !== undefined) : [];
  }

  private hear(dt: number): void {
    const { listener } = this;
    if (!listener) return;
    for (const { device, pad } of this.plugged) {
      if (device.kind !== listener.kind) continue;
      const part = listener.to.get(device.index)?.hear(dt, pad);
      if (!part) continue;
      this.listener = null;
      listener.heard(device, part);
      return;
    }
  }
}

/** What a known wheel does at first. In browsers that count the axes in a way of their own only its buttons are sure. */
function layout(known: KnownWheel | undefined, axes: Axes | undefined, numbers: ReturnType<typeof numbering>): Partial<Bindings> {
  if (!known) return {};
  const { throttle, brake, pad } = axes ?? {};
  return {
    ...(known.steers && numbers !== 'other' ? STEERING : {}), ...(throttle ? { throttle: [throttle] } : {}), ...(brake ? { brake: [brake] } : {}),
    ...(pad ? padActions(pad, known.does) : {}), ...known.does,
  };
}

function browserPads(): readonly (Gamepad | null)[] {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch { // forbidden for this page
    return [];
  }
}

function browserAllows(): boolean {
  try {
    if (!('getGamepads' in navigator)) return false;
    navigator.getGamepads();
    return true;
  } catch {
    return false;
  }
}

const browserName = (): string => globalThis.navigator?.userAgent ?? '';
