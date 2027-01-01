/** The gamepads, steering wheels and pedals that are plugged in, as far as the browser tells, and what the game knows about each of them. */
import type { Action, Bindings } from '../config/controls';
import { AS_GAMEPAD, GAMEPAD_WHEEL, padActions, USUAL_ROTATION, WHEELS, type Axes, type KnownWheel } from '../config/wheels';
import { Emitter } from '../core/events';
import { laidOver, type Board, type Controls } from './Controls';
import { makeOf, nameOf, numbering, soundsLikePedals, soundsLikeWheel } from './identity';
import { Listening } from './Listening';
import { isButton, isHalf, leadOf, partsOf, type PadReadings } from './parts';
import { PRESSED, RELEASED } from './Pressed';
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

/** A device that is plugged in, and for how long it and another gamepad have not said the same, seconds. */
interface Plugged { device: Device; reader: Reader; pad: Gamepad; unlike: Map<Plugged, number> }

const NO_ENDS = {};
/**
 * Two gamepads are really two once they have said different things for so long, seconds: up to then one of them may only lag behind. Something is different
 * when it differs by more than half of its way. Compared are the buttons that every gamepad has.
 */
const APART = { seconds: 0.25, by: 0.5, buttons: 16 };
/** Of every gamepad whose buttons the browser knows. */
const STICKS = ['a0-', 'a0+', 'a1-', 'a1+', 'a2-', 'a2+', 'a3-', 'a3+'];
const STEERING = { left: ['a0-'], right: ['a0+'] };
const PAD_NAMES = ['Pad up', 'Pad right', 'Pad down', 'Pad left'];
const PART_NAMES = [['left', 'Wheel left'], ['right', 'Wheel right'], ['throttle', 'Throttle'], ['brake', 'Brake']] as const;
/** Chrome on Linux does not pass on small movements around the middle of an axis, except with wheels that Linux itself has a driver for: these. */
const COARSE = 'Chrome on Linux does not see small movements of this wheel. Firefox does.';
const FINE = ['c24f', 'c262', 'c26e', 'c294', 'c295', 'c298', 'c299', 'c29a', 'c29b', 'ca03'].map((product) => `046d-${product}`);
/** What it does not pass on, to each side of the middle. What is beyond that it stretches: joydev.c and hid-input.c in the source code of Linux. */
const HIDDEN = 0.125;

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
  /** The id of a gamepad that counts as a steering wheel, because the player is setting it up as one. Nothing of that is saved. */
  supposed: string | null = null;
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
      return { device: this.know(pad), reader: new Reader(), pad, unlike: new Map() };
    });
    const lost = before.filter((p) => !this.plugged.includes(p));
    const found = this.plugged.filter((p) => !before.includes(p));
    if (this.changed || lost.length || found.length) this.renew();
    for (const { device: { board, id }, reader, pad } of this.plugged) {
      reader.update(dt, pad, this.parts(board), this.controls.device(id).ends ?? NO_ENDS, this.controls.of(board).throttle);
    }
    this.compare(dt);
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
    const kind = id === this.supposed ? 'wheel' : said ?? (known || soundsLikeWheel(pad.id) ? 'wheel' : 'pad');
    const standard = pad.mapping === 'standard';
    if (kind === 'pad' && standard) return { board: 'pad', id, kind, name: 'Gamepad', index, ready: true, note: null };
    const axes = known && this.numbers !== 'other' ? known[this.numbers] : undefined;
    this.introduce(id, laidOver(standard && !axes ? { ...AS_GAMEPAD, ...known?.does } : layout(known, axes, this.numbers), found ?? {}));
    const both = (a: Action, b: Action) => [a, b].every((q) => this.controls.of(id)[q].length > 0);
    const ready = !!axes || Object.keys(found ?? {}).length > 0 || both('throttle', 'brake') || (!known && both('left', 'right'));
    // the player should read first what has to be done before it works at all
    const note = known?.note ?? (ready && kind === 'wheel' && this.isCoarse(id) ? COARSE : null);
    return { board: id, id, kind, name: known?.name ?? nameOf(pad.id), index, ready, note };
  }

  /** The browser does not pass on small movements of this wheel. */
  isCoarse(id: string): boolean {
    return this.numbers === 'linux' && /Chrome\//.test(this.browser) && !FINE.includes(id);
  }

  /** How far an axis of this wheel really is from the middle when the browser says that it is so far, out of 1. */
  real(id: string, way: number): number {
    return this.isCoarse(id) ? way * (1 - 2 * HIDDEN) + HIDDEN : way;
  }

  /** False for pedals that have a plug of their own, as far as their name tells. */
  steers({ id, name }: Device): boolean {
    return WHEELS[id]?.steers ?? !soundsLikePedals(name);
  }

  private introduce(board: Board, bindings: Partial<Bindings>): void {
    const text = JSON.stringify(bindings);
    if (this.introduced.get(board) === text) return;
    this.introduced.set(board, text);
    this.controls.introduce(board, bindings);
  }

  /** The player says what a thing is: some wheels look like gamepads to the browser. From now on it is in the list as that. */
  declare(device: Device, kind: Device['kind']): void {
    this.supposed = null;
    this.controls.setDevice(device.id, { kind });
    this.renew();
  }

  /** While the player sets it up as a steering wheel it is in the list as one. */
  suppose(device: Device): void {
    this.supposed = device.id;
    this.renew();
  }

  /** That is over. Tells whether it is a gamepad again, because nothing was kept. */
  settle(): boolean {
    const id = this.supposed;
    this.supposed = null;
    this.renew();
    return this.list.some((d) => d.id === id && d.kind === 'pad');
  }

  /** What is known about a wheel, also if only the browser knows it, for a gamepad. */
  private about(board: Board): Partial<KnownWheel> {
    const like = this.plugged.some(({ device, pad }) => device.board === board && pad.mapping === 'standard');
    return { ...(like ? GAMEPAD_WHEEL : {}), ...WHEELS[board] };
  }

  /** What is written on a part, or what it is there for. Null if the game does not know: then "Button 5" has to do. */
  partName(board: Board, part: string): string | null {
    if (board === 'pad' || board === 'keys') return null;
    const known = this.about(board);
    const way = this.numbers === 'other' ? -1 : known[this.numbers]?.pad?.indexOf(part) ?? -1;
    const name = known.names?.[part] ?? PAD_NAMES[way];
    if (name) return name;
    const bound = this.controls.of(board);
    return this.isPad(board) ? null : PART_NAMES.find(([a]) => bound[a].includes(part))?.[1] ?? null;
  }

  /** It is a gamepad, though perhaps one that the browser does not know. */
  isPad(board: Board): boolean {
    return this.boards.some((d) => d.board === board && d.kind === 'pad');
  }

  /** How far a steering wheel turns from one end to the other, degrees. */
  rotation(board: Board): number {
    return this.controls.device(board).rotation ?? this.firstRotation(board);
  }

  /** The same as long as the player has not set anything. */
  firstRotation(board: Board): number {
    return this.controls.device(board).measured ?? this.about(board).rotation ?? USUAL_ROTATION;
  }

  /** Nobody has told how far this wheel turns: neither the player, nor a measurement, nor its maker. */
  isGuessed(board: Board): boolean {
    const { rotation, measured } = this.controls.device(board);
    return (rotation ?? measured ?? WHEELS[board]?.rotation) === undefined;
  }

  /** How far a part is pressed or moved on any device with this board, 0 to 1. */
  read(board: Board, part: string): number {
    const [first, second] = partsOf(part);
    if (second) return Math.min(this.read(board, first!), this.read(board, second));
    let most = 0;
    for (const { device, reader } of this.plugged) if (device.board === board) most = Math.max(most, reader.read(part, this.controls.device(device.id).ends ?? NO_ENDS));
    return most;
  }

  /** The part is only down or up on all of them, like a key. */
  isPlain(board: Board, part: string): boolean {
    return !!partsOf(part)[1] || this.plugged.every(({ device, reader }) => device.board !== board || reader.isPlain(part));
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
    if (!all) this.bound.set(board, (all = [...new Set(Object.values(this.controls.of(board)).flat().flatMap(partsOf))]));
    return all;
  }

  /** It may be held while another one is pressed, to give that a second meaning: a button that does so already, or one that has nothing else to do. */
  mayLead(board: Board, part: string): boolean {
    const all = Object.values(this.controls.of(board)).flat();
    return isButton(part) && (all.some((code) => leadOf(code) === part) || !all.includes(part));
  }

  private press(): void {
    const before = this.held;
    this.held = new Set();
    for (const plugged of this.plugged) {
      const { device, reader } = plugged;
      const ends = this.controls.device(device.id).ends ?? NO_ENDS;
      for (const part of reader.parts(device.board === 'pad' ? STICKS : this.parts(device.board))) {
        const name = `${device.index} ${part}`;
        if (reader.read(part, ends) <= (before.has(name) ? RELEASED : PRESSED)) continue;
        this.held.add(name);
        if (before.has(name) || this.plugged.some((q) => isTwin(plugged, q) && [before, this.held].some((parts) => parts.has(`${q.device.index} ${part}`)))) continue;
        this.latest = device;
        if (!this.ignored) this.events.emit('down', { device, part });
      }
    }
  }

  /** Follows whether the gamepads say the same. Once two of them have been different for long enough, they are different for good. */
  private compare(dt: number): void {
    const pads = this.plugged.filter(({ device }) => device.board === 'pad');
    for (const [i, a] of pads.entries()) {
      for (const b of pads.slice(i + 1)) {
        const seconds = a.unlike.get(b) ?? 0;
        if (seconds > APART.seconds) continue;
        const now = isAlike(a.pad, b.pad) ? 0 : seconds + dt;
        a.unlike.set(b, now);
        b.unlike.set(a, now);
      }
    }
  }

  /**
   * Calls `heard` with the next part that is pressed or moved on a device of this kind. Returns how to stop waiting for it. What is held at first
   * does not count until it has been let go. `turns`: the steering wheel is meant.
   */
  listen(kind: Device['kind'], heard: (device: Device, part: string) => void, turns = false): () => void {
    const known = (device: Device) => new Set(this.surely(device).filter((part) => !turns || isHalf(part)));
    const ears = (device: Device, pad: Gamepad) => new Listening(pad, known(device), device.board === 'pad', turns);
    const listener = { kind, heard, to: new Map(this.plugged.map(({ device, pad }) => [device.index, ears(device, pad)])) };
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

/**
 * Some wheels are in the browser's list twice, and some programs make an Xbox gamepad of another one, so that the browser shows both. What is down
 * on one of the two already has not been pressed again when the other says so as well.
 */
const isTwin = (a: Plugged, b: Plugged): boolean => a !== b && a.device.board === b.device.board && (a.unlike.get(b) ?? 0) <= APART.seconds;

const isAlike = (a: Gamepad, b: Gamepad): boolean =>
  a.axes.every((v, k) => Math.abs(v - (b.axes[k] ?? v)) <= APART.by) && a.buttons.slice(0, APART.buttons).every(({ value }, k) => Math.abs(value - (b.buttons[k]?.value ?? value)) <= APART.by);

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
